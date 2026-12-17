<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffPosting;
use App\Models\State;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class ChangeRequestApprovalsListTest extends TestCase
{
    use RefreshDatabase;

    private User $approver;

    protected function setUp(): void
    {
        parent::setUp();

        $this->approver = User::factory()->create();
        $role = Role::create(['name' => 'Approver', 'slug' => 'approver', 'scopeless' => true]);
        $role->permissions()->attach(Permission::firstOrCreate(['name' => 'change_request.view_all']));
        $this->approver->roles()->attach($role);

        Gate::define('change_request.view_all', fn () => true);
        Gate::define('change_request.approve', fn () => true);
        Gate::define('change_request.reject', fn () => true);

        $this->actingAs($this->approver);
    }

    /**
     * One request of each kind the list has to present: a staff update, a document update and a posting update.
     */
    private function createMixedRequests(int $sets): void
    {
        for ($i = 0; $i < $sets; $i++) {
            $state = State::factory()->create();
            $staff = Staff::factory()->create();
            ChangeRequest::factory()->create([
                'model_type' => Staff::class,
                'model_id' => $staff->id,
                'service_no' => $staff->service_no,
                'type' => 'UPDATE',
                'data' => ['posting_state_id' => $state->id, 'level' => 8],
            ]);

            $document = StaffDocument::factory()->create([
                'service_no' => $staff->service_no,
                'verifier_id' => User::factory(),
                'verifier_type' => User::class,
            ]);
            ChangeRequest::factory()->create([
                'model_type' => StaffDocument::class,
                'model_id' => $document->id,
                'service_no' => $staff->service_no,
                'type' => 'UPDATE',
                'data' => ['document_type' => 'passport'],
            ]);

            $posting = StaffPosting::factory()->create(['service_no' => $staff->service_no]);
            ChangeRequest::factory()->create([
                'model_type' => StaffPosting::class,
                'model_id' => $posting->id,
                'service_no' => $staff->service_no,
                'type' => 'UPDATE',
                'data' => ['state_id' => $state->id],
            ]);
        }
    }

    private function countListQueries(string $query = ''): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson('/api/v1/change-requests?per_page=100'.$query)->assertOk();
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }

    public function test_list_query_count_does_not_grow_with_rows(): void
    {
        $this->createMixedRequests(2);
        $few = $this->countListQueries();

        $this->createMixedRequests(10);
        $many = $this->countListQueries();

        $this->assertLessThanOrEqual($few, $many, "List ran {$few} queries for 6 rows but {$many} for 36.");
    }

    public function test_detail_labels_are_still_resolved_in_the_full_list(): void
    {
        $this->createMixedRequests(1);

        $rows = collect($this->getJson('/api/v1/change-requests')->assertOk()->json('data.data'));
        $staffRow = $rows->firstWhere('model_type', Staff::class);
        $documentRow = $rows->firstWhere('model_type', StaffDocument::class);

        $state = State::query()->first();
        $this->assertSame($state->state, $staffRow['data_ui']['posting_state_id']);
        $this->assertSame('Passport', $documentRow['data_ui']['document_type']);
        $this->assertSame(User::query()->find($documentRow['model']['verifier_id'])->name, $documentRow['model_ui']['verifier_id']);
    }

    public function test_per_page_is_clamped(): void
    {
        ChangeRequest::factory()->count(3)->create();

        $this->getJson('/api/v1/change-requests?per_page=100000')->assertOk()->assertJsonPath('data.per_page', 100);
        $this->getJson('/api/v1/change-requests?per_page=-5')->assertOk()->assertJsonPath('data.per_page', 1);
        $this->getJson('/api/v1/change-requests?per_page=abc')->assertOk()->assertJsonPath('data.per_page', 15);
    }

    public function test_history_status_filter_excludes_pending_and_counts_match(): void
    {
        ChangeRequest::factory()->count(4)->create(['status' => 'PENDING']);
        ChangeRequest::factory()->count(2)->create(['status' => 'APPROVED']);
        ChangeRequest::factory()->count(3)->create(['status' => 'REJECTED']);

        $response = $this->getJson('/api/v1/change-requests?status=APPROVED,REJECTED&with_counts=1&per_page=2')->assertOk();

        $this->assertSame(5, $response->json('data.total'));
        $this->assertSame(3, $response->json('data.last_page'));
        $this->assertNotContains('PENDING', collect($response->json('data.data'))->pluck('status'));
        $this->assertSame(['PENDING' => 4, 'APPROVED' => 2, 'REJECTED' => 3, 'all' => 9], $response->json('data.status_counts'));

        $this->getJson('/api/v1/change-requests?status[]=APPROVED&status[]=BOGUS')->assertOk()->assertJsonPath('data.total', 2);
    }

    public function test_summary_rows_are_slim_and_show_returns_details(): void
    {
        $this->createMixedRequests(1);

        $row = $this->getJson('/api/v1/change-requests?summary=1')->assertOk()->json('data.data.0');
        foreach (['model', 'data_ui', 'model_ui'] as $heavyKey) {
            $this->assertArrayNotHasKey($heavyKey, $row);
        }
        $this->assertArrayHasKey('data', $row);
        $this->assertArrayHasKey('requested_by', $row);

        $detail = $this->getJson('/api/v1/change-requests/'.$row['id'])->assertOk()->json('data');
        $this->assertSame($row['id'], $detail['id']);
        $this->assertArrayHasKey('data_ui', $detail);
        $this->assertArrayHasKey('model_ui', $detail);
        $this->assertIsArray($detail['model']);

        $this->getJson('/api/v1/change-requests/999999')->assertNotFound();
    }

    public function test_unknown_sort_is_ignored_and_bad_direction_does_not_error(): void
    {
        ChangeRequest::factory()->count(2)->create();

        $this->getJson('/api/v1/change-requests?sort=password&sort_dir=asc')->assertOk();
        $this->getJson('/api/v1/change-requests?sort=created_at&sort_dir=sideways')->assertOk();
        $this->getJson('/api/v1/change-requests?sort=status&sort_dir=asc')->assertOk();
    }

    public function test_approving_an_already_handled_request_fails_cleanly(): void
    {
        $changeRequest = ChangeRequest::factory()->create([
            'type' => 'CREATE',
            'data' => ['service_no' => 'SVC_ONCE', 'surname' => 'Once', 'first_name' => 'Only', 'status' => 1],
        ]);

        $this->postJson("/api/v1/change-requests/{$changeRequest->id}/approve")->assertOk();
        $this->postJson("/api/v1/change-requests/{$changeRequest->id}/approve")
            ->assertStatus(400)
            ->assertJsonPath('message', 'Request is not pending.');

        $this->assertSame(1, Staff::query()->where('service_no', 'SVC_ONCE')->count());
    }

    public function test_reject_requires_a_detailed_reason(): void
    {
        $changeRequest = ChangeRequest::factory()->create();

        $this->postJson("/api/v1/change-requests/{$changeRequest->id}/reject", ['reason' => 'Too short'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reason']);

        $this->postJson("/api/v1/change-requests/{$changeRequest->id}/reject", ['reason' => str_repeat('a', 501)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reason']);

        $this->assertSame('PENDING', $changeRequest->fresh()->status);
    }

    public function test_bulk_approve_reports_each_failure(): void
    {
        $first = ChangeRequest::factory()->create([
            'type' => 'CREATE',
            'data' => ['service_no' => 'SVC_BULK_1', 'surname' => 'Bulk', 'first_name' => 'One', 'status' => 1],
        ]);
        $alreadyRejected = ChangeRequest::factory()->create(['status' => 'REJECTED']);

        $response = $this->postJson('/api/v1/change-requests/bulk-approve', [
            'ids' => [$first->id, $alreadyRejected->id, 999999],
        ])->assertOk();

        $this->assertSame([$first->id], $response->json('data.succeeded'));
        $this->assertSame(3, $response->json('data.total'));
        $this->assertSame([
            ['id' => $alreadyRejected->id, 'message' => 'Request is not pending.'],
            ['id' => 999999, 'message' => 'The record could not be found. It may have been removed.'],
        ], $response->json('data.failed'));
        $this->assertSame('APPROVED', $first->fresh()->status);
    }

    public function test_bulk_reject_validates_reason_and_ids(): void
    {
        $requests = ChangeRequest::factory()->count(2)->create();

        $this->postJson('/api/v1/change-requests/bulk-reject', ['ids' => $requests->pluck('id')->all()])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reason']);

        $this->postJson('/api/v1/change-requests/bulk-reject', ['ids' => [], 'reason' => 'Duplicate submissions'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['ids']);

        $response = $this->postJson('/api/v1/change-requests/bulk-reject', [
            'ids' => $requests->pluck('id')->all(),
            'reason' => 'Duplicate submissions',
        ])->assertOk();

        $this->assertCount(2, $response->json('data.succeeded'));
        $this->assertSame(2, ChangeRequest::query()->where('status', 'REJECTED')->where('rejection_reason', 'Duplicate submissions')->count());
    }

    public function test_bulk_actions_need_permission(): void
    {
        $changeRequest = ChangeRequest::factory()->create();
        Gate::define('change_request.approve', fn () => false);

        $this->postJson('/api/v1/change-requests/bulk-approve', ['ids' => [$changeRequest->id]])->assertForbidden();
        $this->assertSame('PENDING', $changeRequest->fresh()->status);
    }

    public function test_exception_response_keeps_validation_errors_as_422(): void
    {
        $controller = new class
        {
            use \App\Traits\ApiResponseTrait;

            public function respond(\Throwable $exception)
            {
                return $this->exceptionResponse($exception, 'Friendly fallback.');
            }

            public function message(\Throwable $exception): array
            {
                return $this->exceptionMessage($exception, 'Friendly fallback.');
            }
        };

        $exception = \Illuminate\Validation\ValidationException::withMessages(['reason' => 'The reason is too short.']);

        $this->assertSame(['The reason is too short.', 422], $controller->message($exception));
        $this->expectException(\Illuminate\Validation\ValidationException::class);
        $controller->respond($exception);
    }
}
