<?php

namespace App\Services;

use App\Models\Staff;
use App\Models\StaffPosting;
use App\Support\ListPageSize;
use Carbon\Carbon;
use Exception;
use Illuminate\Support\Facades\DB;

class StaffPostingService extends BaseService
{
    public function __construct(protected PostingResolver $resolver) {}

    /**
     * Record a movement: close the current active posting, open a new active one,
     * and sync the staff record's current-posting columns.
     *
     * @param  array<string, mixed>  $normalized  output of PostingResolver::normalize()
     * @param  array<string, mixed>  $extra  extra staff_postings columns (reason, remarks, end_date, creator)
     */
    public function recordMovement(Staff $staff, array $normalized, mixed $startDate, array $extra = []): StaffPosting
    {
        return DB::transaction(function () use ($staff, $normalized, $startDate, $extra) {
            $startDate = $startDate ? Carbon::parse($startDate)->toDateString() : now()->toDateString();

            StaffPosting::query()
                ->where('service_no', $staff->service_no)
                ->where('status', 'active')
                ->get()
                ->each(function (StaffPosting $previous) use ($startDate) {
                    $previous->update([
                        'status' => 'completed',
                        'end_date' => $previous->end_date ?? $startDate,
                    ]);
                });

            $posting = StaffPosting::create(array_merge(
                $this->resolver->toPostingColumns($normalized),
                [
                    'service_no' => $staff->service_no,
                    'start_date' => $startDate,
                    'status' => 'active',
                ],
                array_intersect_key($extra, array_flip(['reason', 'remarks', 'end_date', 'station_location', 'created_by_type', 'created_by_id']))
            ));

            $this->syncStaff($staff, $normalized, $startDate, $posting->station_name);

            return $posting;
        });
    }

    /**
     * Write the current posting onto the staff record without firing model events.
     *
     * @param  array<string, mixed>  $normalized
     */
    public function syncStaff(Staff $staff, array $normalized, mixed $postingDate, ?string $label): void
    {
        $staff->forceFill(array_merge($normalized, [
            'command_post_date' => $postingDate,
            'station' => $label,
        ]))->saveQuietly();
    }

    /**
     * Apply an approved change to a staff record's posting fields.
     * A location change records a movement; a date-only change corrects the active posting.
     *
     * @param  array<string, mixed>  $data  raw staff update data
     */
    public function applyStaffPostingChange(Staff $staff, array $data, string $reason = 'Posting update'): void
    {
        $hasLocation = PostingResolver::hasPostingFields($data) && ! empty($data['posting_category'] ?? $staff->posting_category);
        $hasDate = array_key_exists('command_post_date', $data);

        if (! $hasLocation && ! $hasDate) {
            return;
        }

        $before = $this->resolver->normalize([], $this->resolver->fromStaff($staff)) ?? [];
        $after = $hasLocation ? $this->resolver->normalize($data, $this->resolver->fromStaff($staff)) : null;
        $date = $data['command_post_date'] ?? $staff->command_post_date;

        if ($after && $this->resolver->locationChanged($before, $after)) {
            $this->recordMovement($staff, $after, $date, ['reason' => $reason]);

            return;
        }

        if ($hasDate) {
            $staff->forceFill(['command_post_date' => $date])->saveQuietly();
            StaffPosting::query()
                ->where('service_no', $staff->service_no)
                ->where('status', 'active')
                ->whereNotNull('posting_category')
                ->update(['start_date' => $date ? Carbon::parse($date)->toDateString() : null]);
        }
    }

    /**
     * Create Staff Posting. Structured (category) postings that are active become the
     * staff's current posting; legacy free-text postings only sync the station.
     */
    public function create(array $data)
    {
        return DB::transaction(function () use ($data) {
            $creator = $this->creatorColumns($data);
            unset($data['created_by']);
            $staff = Staff::query()->where('service_no', $data['service_no'])->first();

            if (! empty($data['posting_category'])) {
                $normalized = $this->resolver->normalize($data);
                $extra = array_merge($creator, array_intersect_key($data, array_flip(['reason', 'remarks', 'end_date'])));

                if (($data['status'] ?? 'active') === 'active' && $staff) {
                    $posting = $this->recordMovement($staff, $normalized, $data['start_date'] ?? null, $extra);
                } else {
                    $posting = StaffPosting::create(array_merge(
                        $this->resolver->toPostingColumns($normalized),
                        ['service_no' => $data['service_no'], 'start_date' => $data['start_date'], 'status' => $data['status']],
                        $extra
                    ));
                }

                return $posting->load(['staff', 'creator']);
            }

            $posting = StaffPosting::create(array_merge($data, $creator));

            if ($posting->status === 'active' && $staff) {
                $staff->update(['station' => $posting->station_name]);
            }

            return $posting->load(['staff', 'creator']);
        });
    }

    /**
     * Update Staff Posting. Editing the active structured posting re-syncs the staff record.
     */
    public function update($id, array $data)
    {
        return DB::transaction(function () use ($id, $data) {
            $posting = StaffPosting::findOrFail($id);

            if (PostingResolver::hasPostingFields($data)) {
                $normalized = $this->resolver->normalize($data, $this->resolver->fromPosting($posting));
                if ($normalized) {
                    $data = array_merge($data, $this->resolver->toPostingColumns($normalized));
                }
                unset($data['posting_state_id'], $data['prison']);
            }

            $wasActive = $posting->status === 'active';
            $posting->update($data);
            $posting->refresh();

            $staff = Staff::query()->where('service_no', $posting->service_no)->first();

            if ($staff && $posting->status === 'active') {
                if ($posting->posting_category) {
                    $this->syncStaff(
                        $staff,
                        $this->resolver->normalize([], $this->resolver->fromPosting($posting)),
                        $posting->start_date?->toDateString(),
                        $posting->station_name
                    );
                } else {
                    $staff->update(['station' => $posting->station_name]);
                }
            } elseif ($wasActive) {
                $this->afterActivePostingEnded($posting);
            }

            return $posting->fresh(['staff', 'creator']);
        });
    }

    /**
     * An active posting was completed, terminated or deleted: the staff's current posting
     * becomes the next active structured posting, or "not posted" when there is none.
     * Legacy free-text postings keep their old behaviour of only syncing the station.
     */
    private function afterActivePostingEnded(StaffPosting $posting): void
    {
        $staff = Staff::query()->where('service_no', $posting->service_no)->first();
        if (! $staff) {
            return;
        }

        $others = StaffPosting::query()
            ->where('service_no', $posting->service_no)
            ->where('id', '!=', $posting->id)
            ->where('status', 'active')
            ->latest('id');

        if (! $posting->posting_category) {
            if ($staff->station === $posting->station_name) {
                $staff->update(['station' => (clone $others)->value('station_name')]);
            }

            return;
        }

        $next = (clone $others)->whereNotNull('posting_category')->first();

        if ($next) {
            $this->syncStaff(
                $staff,
                $this->resolver->normalize([], $this->resolver->fromPosting($next)),
                $next->start_date?->toDateString(),
                $next->station_name
            );

            return;
        }

        $staff->forceFill([
            'posting_category' => null,
            'posting_state_id' => null,
            'zone_id' => null,
            'prison' => null,
            'training_institute_id' => null,
            'command_post_date' => null,
            'station' => null,
        ])->saveQuietly();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function creatorColumns(array $data): array
    {
        if (! isset($data['created_by'])) {
            return array_intersect_key($data, array_flip(['created_by_type', 'created_by_id']));
        }

        if (is_object($data['created_by'])) {
            return ['created_by_type' => get_class($data['created_by']), 'created_by_id' => $data['created_by']->getKey()];
        }

        return ['created_by_type' => 'App\Models\User', 'created_by_id' => $data['created_by']];
    }

    /**
     * Delete resource.
     *
     * @param  int|string  $id
     * @return bool
     */
    public function delete($id)
    {
        return DB::transaction(function () use ($id) {
            $posting = $this->find($id);
            $wasActive = $posting->status === 'active';

            $deleted = $posting->delete();

            if ($wasActive) {
                $this->afterActivePostingEnded($posting);
            }

            return $deleted;
        });
    }

    /**
     * Find resource.
     *
     * @param  int|string  $id
     * @return mixed
     */
    public function find($id)
    {
        return StaffPosting::with(['staff', 'creator'])->findOrFail($id);
    }

    /**
     * List resources with filters.
     */
    public function all(array $filters = [])
    {
        return StaffPosting::with(['staff', 'creator'])->filter($filters)
            ->paginate($filters['per_page'] ?? 15);
    }

    /**
     * List resources with relationships.
     */
    public function allWithRelationships(array $filters = [])
    {
        return StaffPosting::with(['staff', 'creator'])->filter($filters)
            ->paginate($filters['per_page'] ?? 15);
    }

    /**
     * Paginated list for the postings page: only the staff columns a row shows,
     * with ranks loaded up front (no query per row), and a capped page size.
     */
    public function listPage(array $filters = [])
    {
        $page = StaffPosting::with(Staff::listRowRelation())
            ->filter($filters)
            ->paginate(ListPageSize::from($filters));

        Staff::trimListRowAppends($page->getCollection());

        return $page;
    }

    /**
     * Complete a posting.
     */
    public function completePosting(StaffPosting $posting, string $endDate, ?string $remarks = null)
    {
        return DB::transaction(function () use ($posting, $endDate, $remarks) {
            $data = [
                'status' => 'completed',
                'end_date' => $endDate,
            ];

            if ($remarks) {
                $data['remarks'] = $remarks;
            }

            $wasActive = $posting->status === 'active';
            $posting->update($data);

            if ($wasActive) {
                $this->afterActivePostingEnded($posting);
            }

            return $posting->fresh(['staff', 'creator']);
        });
    }

    /**
     * Get statistics about staff postings.
     */
    public function getStatistics(): array
    {
        $totalPostings = StaffPosting::count();
        $activePostings = StaffPosting::where('status', 'active')->count();
        $completedPostings = StaffPosting::where('status', 'completed')->count();
        $terminatedPostings = StaffPosting::where('status', 'terminated')->count();

        $postingsByType = StaffPosting::selectRaw('type, COUNT(*) as count')
            ->groupBy('type')
            ->get()
            ->pluck('count', 'type')
            ->toArray();

        $currentMonthPostings = StaffPosting::whereMonth('start_date', now()->month)
            ->whereYear('start_date', now()->year)
            ->count();

        return [
            'total' => $totalPostings,
            'active' => $activePostings,
            'completed' => $completedPostings,
            'terminated' => $terminatedPostings,
            'by_type' => $postingsByType,
            'current_month' => $currentMonthPostings,
        ];
    }

    /**
     * Execute Change Request.
     */
    public function executeRequest($request)
    {
        $data = $request->data;

        if ($request->type === 'CREATE') {
            return $this->create($data);
        } elseif ($request->type === 'UPDATE' || $request->type === 'SENSITIVE') {
            return $this->update($request->model_id, $data);
        } elseif ($request->type === 'DELETE') {
            return $this->delete($request->model_id);
        }

        throw new Exception('Invalid request type: '.$request->type);
    }
}
