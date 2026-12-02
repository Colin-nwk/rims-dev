<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreStaffEducationRequest;
use App\Http\Requests\UpdateStaffEducationRequest;
use App\Models\Staff;
use App\Models\StaffEducation;
use App\Services\ChangeRequestService;
use App\Services\StaffEducationService;
use App\Support\ListPageSize;
use App\Traits\ApiResponseTrait;
use App\Traits\FileUploadTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StaffEducationController extends Controller
{
    use ApiResponseTrait, FileUploadTrait;

    public function __construct(
        protected ChangeRequestService $changeRequestService,
        protected StaffEducationService $staffEducationService
    ) {}

    /**
     * Check if the current user is a staff member (not admin)
     */
    private function isStaffUser(): bool
    {
        $user = request()->user();

        return $user instanceof \App\Models\Staff;
    }

    /**
     * Get the current staff user's service number
     */
    private function getStaffServiceNo(): ?string
    {
        $user = request()->user();
        if ($user instanceof \App\Models\Staff) {
            return $user->service_no;
        }

        return null;
    }

    /**
     * Constrain qualifications to staff whose current posting matches the location filters.
     */
    private function applyStaffLocationFilters($query, Request $request): void
    {
        $constraints = [
            'posting_category' => fn ($q, $v) => (new Staff)->filterPostingCategory($q, $v),
            'posting_state_id' => fn ($q, $v) => (new Staff)->filterPostingStateId($q, $v),
            'prison' => fn ($q, $v) => (new Staff)->filterPrison($q, $v),
            'zone_id' => fn ($q, $v) => $q->where('zone_id', (int) $v),
            'training_institute_id' => fn ($q, $v) => $q->where('training_institute_id', (int) $v),
        ];

        foreach ($constraints as $key => $constraint) {
            $value = $request->input($key);
            if ($value === null || $value === '') {
                continue;
            }

            $query->whereHas('staff', fn ($staffQuery) => $constraint($staffQuery, $value));
        }
    }

    /**
     * Columns the qualifications list may be sorted by.
     *
     * @var list<string>
     */
    private const SORTABLE = ['start_date', 'end_date', 'institution', 'course', 'type', 'created_at'];

    public function index(Request $request): JsonResponse
    {
        $isStaffUser = $this->isStaffUser();

        if (! $isStaffUser) {
            $this->authorize('staff-education.view');
        }

        // Staff see only their own rows and the table has no staff column, so skip the staff load
        $query = $isStaffUser
            ? StaffEducation::query()->where('service_no', $this->getStaffServiceNo())
            : StaffEducation::with(Staff::listRowRelation());

        if (! $isStaffUser && $request->filled('service_no')) {
            $query->where('service_no', $request->input('service_no'));
        }

        if ($request->filled('institution')) {
            $query->where('institution', 'like', $this->likeTerm($request->input('institution')));
        }

        if ($request->filled('course')) {
            $query->where('course', 'like', $this->likeTerm($request->input('course')));
        }

        if ($request->filled('type')) {
            $query->where('type', $request->input('type'));
        }

        foreach (['start_date' => 'start_date', 'end_date' => 'end_date'] as $prefix => $column) {
            if ($request->filled("{$prefix}_from")) {
                $query->where($column, '>=', $request->input("{$prefix}_from"));
            }
            if ($request->filled("{$prefix}_to")) {
                $query->where($column, '<=', $request->input("{$prefix}_to"));
            }
        }

        // Filter by the staff member's current posting (same keys as the staff directory)
        $this->applyStaffLocationFilters($query, $request);

        // Search across institution, course, service number and staff name
        if ($request->filled('search')) {
            $term = $this->likeTerm((string) $request->input('search'));
            $query->where(function ($q) use ($term) {
                $q->where('institution', 'like', $term)
                    ->orWhere('course', 'like', $term)
                    ->orWhere('service_no', 'like', $term)
                    ->orWhereHas('staff', function ($staffQuery) use ($term) {
                        $staffQuery->where(fn ($inner) => $inner->where('surname', 'like', $term)->orWhere('first_name', 'like', $term));
                    });
            });
        }

        // Both certificate counts in one query over the same filters
        $stats = (clone $query)
            ->setEagerLoads([])
            ->selectRaw("count(*) as total, sum(case when url is not null and url <> '' then 1 else 0 end) as with_certificate")
            ->first();
        $total = (int) ($stats->total ?? 0);
        $withCertificate = (int) ($stats->with_certificate ?? 0);

        $sortField = in_array($request->input('sort_by'), self::SORTABLE, true) ? $request->input('sort_by') : 'start_date';
        $sortDirection = strtolower((string) $request->input('sort_direction', 'desc')) === 'asc' ? 'asc' : 'desc';
        $query->orderBy($sortField, $sortDirection)->orderByDesc('id');

        $educations = $query->paginate(ListPageSize::from($request->all()));

        if (! $isStaffUser) {
            Staff::trimListRowAppends($educations->getCollection());
        }

        $response = $educations->toArray();
        $response['stats'] = [
            'with_certificate' => $withCertificate,
            'without_certificate' => $total - $withCertificate,
        ];

        return $this->collectionResponse($response);
    }

    /**
     * Contains-match pattern with the user's % and _ treated literally.
     */
    private function likeTerm(string $value): string
    {
        return '%'.addcslashes($value, '%_\\').'%';
    }

    public function store(StoreStaffEducationRequest $request): JsonResponse
    {
        // Skip authorization for staff users (they can only create records for themselves)
        if (! $this->isStaffUser()) {
            $this->authorize('staff-education.create');
        }

        $storedPath = null;

        try {
            $data = $request->validated();

            // Staff users can only create records for themselves
            if ($this->isStaffUser()) {
                $data['service_no'] = $this->getStaffServiceNo();
            }

            if ($request->hasFile('url')) {
                $type = $data['type'] ?? 'certificate';
                $storedPath = $this->storeUploadOrFail(
                    $request->file('url'),
                    'staff/education',
                    "{$data['service_no']}_education_{$type}_".now()->timestamp
                )['path'];
                $data['url'] = $storedPath;
            }

            // Submit change request for approval
            $changeRequest = $this->changeRequestService->submit(
                'App\Models\StaffEducation',
                'CREATE',
                $data,
                $request->user(),
                $data['service_no']
            );

            return $this->successResponse($changeRequest, 'Education record submitted for approval.', 201);
        } catch (\Exception $e) {
            $this->discardStoredUpload($storedPath);

            return $this->exceptionResponse($e, 'We could not submit this qualification. Please try again.');
        }
    }

    public function show(StaffEducation $staffEducation): JsonResponse
    {
        // Staff users can only view their own records (skip authorization for self-service)
        if ($this->isStaffUser()) {
            if ($staffEducation->service_no !== $this->getStaffServiceNo()) {
                return $this->errorResponse('Unauthorized to view this record', 403);
            }
        } else {
            $this->authorize('staff-education.view');
        }

        return $this->successResponse($staffEducation->load(['staff.presentRank', 'staff.initialRank']));
    }

    public function update(UpdateStaffEducationRequest $request, StaffEducation $staffEducation): JsonResponse
    {
        // Staff users can only edit their own records (skip authorization for self-service)
        if ($this->isStaffUser()) {
            if ($staffEducation->service_no !== $this->getStaffServiceNo()) {
                return $this->errorResponse('Unauthorized to edit this record', 403);
            }
        } else {
            $this->authorize('staff-education.edit');
        }

        $storedPath = null;

        try {
            $data = $request->validated();

            // Staff users cannot change the service_no
            if ($this->isStaffUser()) {
                unset($data['service_no']);
            }

            if ($request->hasFile('url')) {
                $serviceNo = $data['service_no'] ?? $staffEducation->service_no;
                $type = $data['type'] ?? $staffEducation->type;
                $storedPath = $this->storeUploadOrFail(
                    $request->file('url'),
                    'staff/education',
                    "{$serviceNo}_education_{$type}_".now()->timestamp
                )['path'];
                $data['url'] = $storedPath;
            }

            // Submit change request for approval
            $changeRequest = $this->changeRequestService->submit(
                'App\Models\StaffEducation',
                'UPDATE',
                $data,
                $request->user(),
                $staffEducation->service_no,
                $staffEducation->id
            );

            return $this->successResponse($changeRequest, 'Education record update submitted for approval.');
        } catch (\Exception $e) {
            $this->discardStoredUpload($storedPath);

            return $this->exceptionResponse($e, 'We could not submit this qualification update. Please try again.');
        }
    }

    public function destroy(StaffEducation $staffEducation): JsonResponse
    {
        // Staff users can only delete their own records (skip authorization for self-service)
        if ($this->isStaffUser()) {
            if ($staffEducation->service_no !== $this->getStaffServiceNo()) {
                return $this->errorResponse('Unauthorized to delete this record', 403);
            }
        } else {
            $this->authorize('staff-education.delete');
        }

        try {
            $this->staffEducationService->delete($staffEducation->id);

            return $this->successResponse(null, 'Education record deleted successfully');
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'We could not delete this qualification. Please try again.');
        }
    }
}
