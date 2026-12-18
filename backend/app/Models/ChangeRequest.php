<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ChangeRequest extends Model
{
    use \App\Traits\FilterableTrait, HasFactory;

    public $searchable = ['service_no', 'model_type', 'type', 'status'];

    public $filterable = ['status', 'type', 'model_type', 'service_no', 'requested_by_id'];

    /**
     * Statuses a change request can be in.
     *
     * @var list<string>
     */
    public const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

    /**
     * Columns the list may be sorted by.
     *
     * @var list<string>
     */
    public const SORTABLE = ['created_at', 'updated_at', 'status', 'type', 'service_no'];

    protected $fillable = [
        'model_type',
        'model_id',
        'service_no',
        'type',
        'data',
        'status',
        'requested_by_id',
        'requested_by_type',
        'approved_by',
        'rejection_reason',
    ];

    protected $casts = [
        'data' => 'array',
    ];

    /** Keys in `data` whose values must never leave the server (the stored value is a hash). */
    public const SECRET_DATA_KEYS = ['password', 'password_confirmation', 'current_password', 'remember_token'];

    /**
     * Approvers see that a password was set, never its hash. `data` itself keeps the hash,
     * because approving the request needs it.
     *
     * @return array<string, mixed>
     */
    public function toArray()
    {
        $array = parent::toArray();

        if (isset($array['data']) && is_array($array['data'])) {
            foreach (self::SECRET_DATA_KEYS as $key) {
                if (array_key_exists($key, $array['data'])) {
                    $array['data'][$key] = $array['data'][$key] === null ? null : '(set)';
                }
            }
        }

        return $array;
    }

    /**
     * Filter by one status or several: "APPROVED", "APPROVED,REJECTED" or ["APPROVED", "REJECTED"].
     * Unknown values are ignored; if none are valid, no status filter is applied.
     *
     * @param  \Illuminate\Database\Eloquent\Builder<ChangeRequest>  $query
     * @param  string|array<int, string>|null  $value
     */
    public function filterStatus($query, string|array|null $value): void
    {
        $statuses = collect(is_array($value) ? $value : explode(',', (string) $value))
            ->map(fn ($status) => strtoupper(trim((string) $status)))
            ->filter(fn (string $status) => in_array($status, self::STATUSES, true))
            ->unique()
            ->values();

        if ($statuses->isEmpty()) {
            return;
        }

        $statuses->count() === 1
            ? $query->where('status', $statuses->first())
            : $query->whereIn('status', $statuses->all());
    }

    public function requestedBy()
    {
        return $this->morphTo();
    }

    public function approvedBy()
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function model()
    {
        return $this->morphTo();
    }

    /**
     * Free-text search over the service number, the email or name in the request data,
     * the staff member or user the request is about, and whoever submitted it.
     */
    public function scopeSearchTerm($query, ?string $term)
    {
        $term = trim((string) $term);
        if ($term === '') {
            return $query;
        }

        $like = '%'.$term.'%';
        $staffColumns = ['email', 'surname', 'first_name', 'service_no'];
        $userColumns = ['email', 'name'];

        $matchColumns = fn (array $columns) => function ($subQuery) use ($columns, $like) {
            $subQuery->where(function ($group) use ($columns, $like) {
                foreach ($columns as $column) {
                    $group->orWhere($column, 'like', $like);
                }
            });
        };

        return $query->where(function ($q) use ($like, $staffColumns, $userColumns, $matchColumns) {
            $q->where('service_no', 'like', $like)
                ->orWhere('data->email', 'like', $like)
                ->orWhereHasMorph('model', [Staff::class], $matchColumns($staffColumns))
                ->orWhereHasMorph('model', [User::class], $matchColumns($userColumns))
                ->orWhereHasMorph('requestedBy', [Staff::class], $matchColumns($staffColumns))
                ->orWhereHasMorph('requestedBy', [User::class], $matchColumns($userColumns));
        });
    }

    public function scopeVisibleTo($query, $user)
    {
        if ($user->cannot('change_request.view_all')) {
            // For staff users, show both:
            // 1. Requests they submitted (requested_by_id matches their ID)
            // 2. Requests about their profile (service_no matches their service_no)
            if ($user instanceof \App\Models\Staff) {
                return $query->where(function ($q) use ($user) {
                    $q->where('requested_by_id', $user->id)
                        ->orWhere('service_no', $user->service_no);
                });
            }

            // For non-staff users without view_all permission, only show their own requests
            return $query->where('requested_by_id', $user->id);
        }

        $roles = $user->roles;
        if ($roles->contains('scopeless', true)) {
            return $query;
        }

        $stateIds = $roles->pluck('state_id')->filter()->values()->toArray();
        $zoneIds = $roles->pluck('zone_id')->filter()->values()->toArray();

        return $query->where(function ($q) use ($user, $stateIds, $zoneIds) {
            // Match via Model (Updates)
            $q->whereHasMorph('model', [\App\Models\Staff::class], function ($sq) use ($stateIds, $zoneIds) {
                $sq->where(function ($iq) use ($stateIds, $zoneIds) {
                    if (! empty($stateIds)) {
                        $iq->orWhereIn('posting_state_id', $stateIds);
                    }
                    if (! empty($zoneIds)) {
                        $iq->orWhereIn('zone_id', $zoneIds);
                    }
                });
            });

            // Match via Data JSON (Creates)
            if (! empty($stateIds)) {
                $q->orWhereIn('data->posting_state_id', $stateIds);
            }
            if (! empty($zoneIds)) {
                $q->orWhereIn('data->zone_id', $zoneIds);
            }

            // Always allow seeing own requests
            $q->orWhere('requested_by_id', $user->id);
        });
    }
}
