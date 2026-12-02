<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\BulkChangeRequestActionRequest;
use App\Http\Requests\RejectChangeRequestRequest;
use App\Models\ChangeRequest;
use App\Models\Staff;
use App\Services\ChangeRequestDisplayValueService;
use App\Services\ChangeRequestService;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChangeRequestController extends Controller
{
    use ApiResponseTrait;

    private const DEFAULT_PER_PAGE = 15;

    private const MAX_PER_PAGE = 100;

    public function __construct(
        protected ChangeRequestService $changeRequestService,
        protected ChangeRequestDisplayValueService $displayResolver,
    ) {}

    /**
     * List change requests the user may see.
     *
     * Query flags:
     * - summary=1: slim rows for tables (no current model or display maps); fetch one with show() for details.
     * - with_counts=1: adds status_counts (PENDING/APPROVED/REJECTED/all) for the same search and filters, ignoring status.
     */
    public function index(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', self::DEFAULT_PER_PAGE) ?: self::DEFAULT_PER_PAGE, 1), self::MAX_PER_PAGE);
        $filters = $this->listFilters($request);

        $requests = $this->listQuery($request, $filters)
            ->with($request->boolean('summary') ? ['requestedBy', 'approvedBy'] : ['requestedBy', 'approvedBy', 'model'])
            ->paginate($perPage);

        if ($request->boolean('summary')) {
            $requests->getCollection()->transform(
                fn (ChangeRequest $changeRequest) => $changeRequest->toArray()
            );
        } else {
            $requests->setCollection(collect($this->present($requests->getCollection())));
        }

        $payload = $requests->toArray();

        if ($request->boolean('with_counts')) {
            $payload['status_counts'] = $this->statusCounts($request, $filters);
        }

        return $this->collectionResponse($payload);
    }

    /**
     * One change request with the current model and display maps, for the detail and approve views.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $changeRequest = ChangeRequest::visibleTo($request->user())
            ->with(['requestedBy', 'approvedBy', 'model'])
            ->find($id);

        if (! $changeRequest) {
            return $this->errorResponse('The request could not be found. It may have been removed.', 404);
        }

        return $this->successResponse($this->present(new Collection([$changeRequest]))[0]);
    }

    public function approve(Request $request, $id)
    {
        $this->authorize('change_request.approve');
        try {
            $approverId = $request->user()->id;
            $result = $this->changeRequestService->approve($id, $approverId);

            return $this->successResponse($result, 'Request approved and executed successfully.');
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'The request could not be approved. Please try again.');
        }
    }

    public function reject(RejectChangeRequestRequest $request, $id)
    {
        $this->authorize('change_request.reject');

        try {
            $approverId = $request->user()->id;
            $result = $this->changeRequestService->reject($id, $approverId, $request->validated('reason'));

            return $this->successResponse($result, 'Request rejected.');
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'The request could not be rejected. Please try again.');
        }
    }

    /**
     * Approve several requests. Each one is approved in its own transaction, so one failure
     * does not undo the others; the response lists which succeeded and why the rest failed.
     */
    public function bulkApprove(BulkChangeRequestActionRequest $request): JsonResponse
    {
        $this->authorize('change_request.approve');
        $approverId = $request->user()->id;

        return $this->bulkResponse(
            $request->validated('ids'),
            fn (int $id) => $this->changeRequestService->approve($id, $approverId),
            'The request could not be approved.',
            'approved',
        );
    }

    /**
     * Reject several requests with one shared reason.
     */
    public function bulkReject(BulkChangeRequestActionRequest $request): JsonResponse
    {
        $this->authorize('change_request.reject');
        $approverId = $request->user()->id;
        $reason = $request->validated('reason');

        return $this->bulkResponse(
            $request->validated('ids'),
            fn (int $id) => $this->changeRequestService->reject($id, $approverId, $reason),
            'The request could not be rejected.',
            'rejected',
        );
    }

    /**
     * @param  array<int, int>  $ids
     * @param  callable(int): mixed  $action
     */
    private function bulkResponse(array $ids, callable $action, string $fallback, string $verb): JsonResponse
    {
        $succeeded = [];
        $failed = [];

        foreach ($ids as $id) {
            try {
                $action((int) $id);
                $succeeded[] = (int) $id;
            } catch (\Exception $e) {
                [$message] = $this->exceptionMessage($e, $fallback);
                $failed[] = ['id' => (int) $id, 'message' => $message];
            }
        }

        $total = count($ids);

        return $this->successResponse(
            ['succeeded' => $succeeded, 'failed' => $failed, 'total' => $total],
            count($succeeded).' of '.$total.' requests '.$verb.'.',
        );
    }

    /**
     * Filters the list accepts (search is handled separately by searchTerm).
     *
     * @return array<string, mixed>
     */
    private function listFilters(Request $request): array
    {
        $filters = $request->only(['status', 'type', 'model_type', 'service_no', 'requested_by_id']);

        $sort = $request->input('sort');
        if (is_string($sort) && in_array($sort, ChangeRequest::SORTABLE, true)) {
            $filters['sort'] = $sort;
            $filters['sort_dir'] = strtolower((string) $request->input('sort_dir')) === 'asc' ? 'asc' : 'desc';
        }

        return $filters;
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<ChangeRequest>
     */
    private function listQuery(Request $request, array $filters): Builder
    {
        $query = ChangeRequest::visibleTo($request->user())
            ->searchTerm($request->input('search'))
            ->filter($filters);

        // Stable order when several rows share the sort value
        return $query->orderByDesc('id');
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array{PENDING: int, APPROVED: int, REJECTED: int, all: int}
     */
    private function statusCounts(Request $request, array $filters): array
    {
        unset($filters['status'], $filters['sort'], $filters['sort_dir']);

        $counts = ChangeRequest::visibleTo($request->user())
            ->searchTerm($request->input('search'))
            ->filter($filters)
            ->reorder()
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $result = ['PENDING' => 0, 'APPROVED' => 0, 'REJECTED' => 0];
        foreach ($counts as $status => $count) {
            if (array_key_exists($status, $result)) {
                $result[$status] = (int) $count;
            }
        }
        $result['all'] = (int) $counts->sum();

        return $result;
    }

    /**
     * Full rows: request fields, the current model (posting keys aliased) and the display maps.
     * Relations and labels are loaded for the whole set at once, not per row.
     *
     * @param  Collection<int, ChangeRequest>  $changeRequests
     * @return array<int, array<string, mixed>>
     */
    private function present(Collection $changeRequests): array
    {
        $changeRequests->loadMorph('model', [Staff::class => ['details', 'education', 'presentRank', 'initialRank']]);

        $modelPayloads = [];
        foreach ($changeRequests as $changeRequest) {
            $modelPayloads[$changeRequest->id] = $this->displayResolver->presentModel($changeRequest);
        }

        $this->displayResolver->warmForRequests($changeRequests, $modelPayloads);

        return $changeRequests->map(function (ChangeRequest $changeRequest) use ($modelPayloads) {
            $modelPayload = $modelPayloads[$changeRequest->id];

            return array_merge(
                $changeRequest->unsetRelation('model')->toArray(),
                ['model' => $modelPayload],
                $this->displayResolver->mapsFor($changeRequest, $modelPayload ?? []),
            );
        })->values()->all();
    }
}
