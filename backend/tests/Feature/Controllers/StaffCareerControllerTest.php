<?php

namespace Tests\Feature\Controllers;

use App\Models\Staff;
use App\Models\StaffCareer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StaffCareerControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_user_cannot_access_career_history()
    {
        $staff = Staff::factory()->create();

        $response = $this->getJson("/api/v1/staff/{$staff->service_no}/career-history");
        $response->assertStatus(401);
    }

    public function test_staff_can_view_their_own_career_history()
    {
        // Create staff without rank to avoid automatic career record creation
        $staff = Staff::factory()->create([
            'present_rank' => null,
        ]);
        $staffCareer = StaffCareer::factory()->create([
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);

        $response = $this->actingAs($staff, 'sanctum')->getJson("/api/v1/staff/{$staff->service_no}/career-history");

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.old_value', 'Corporal')
            ->assertJsonPath('data.0.new_value', 'Sergeant');
    }

    public function test_authenticated_user_with_permission_can_view_any_career_history()
    {
        $user = User::factory()->create();
        // Create staff without rank to avoid automatic career record creation
        $staff = Staff::factory()->create([
            'present_rank' => null,
        ]);
        $staffCareer = StaffCareer::factory()->create([
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);

        // Grant permission
        \Illuminate\Support\Facades\Gate::define('staff.view', fn () => true);

        $response = $this->actingAs($user, 'sanctum')->getJson("/api/v1/staff/{$staff->service_no}/career-history");

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.old_value', 'Corporal')
            ->assertJsonPath('data.0.new_value', 'Sergeant');
    }

    public function test_unauthorized_user_cannot_view_other_staff_career_history()
    {
        $user = User::factory()->create();
        $otherStaff = Staff::factory()->create();
        $staffCareer = StaffCareer::factory()->create([
            'service_no' => $otherStaff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);

        $response = $this->actingAs($user, 'sanctum')->getJson("/api/v1/staff/{$otherStaff->service_no}/career-history");
        $response->assertStatus(403);
    }

    public function test_can_retrieve_specific_career_record()
    {
        $staff = Staff::factory()->create();
        $staffCareer = StaffCareer::factory()->create([
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);

        // Grant permission
        \Illuminate\Support\Facades\Gate::define('staff.view', fn () => true);

        $user = User::factory()->create();
        $response = $this->actingAs($user, 'sanctum')
            ->getJson("/api/v1/staff/{$staff->service_no}/career-history/{$staffCareer->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $staffCareer->id)
            ->assertJsonPath('data.old_value', 'Corporal')
            ->assertJsonPath('data.new_value', 'Sergeant');
    }

    public function test_can_create_manual_career_record()
    {
        $user = User::factory()->create();
        $staff = Staff::factory()->create();

        // Grant permission
        \Illuminate\Support\Facades\Gate::define('staff.edit', fn () => true);

        $data = [
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
            'reason' => 'Promotion',
        ];

        $response = $this->actingAs($user, 'sanctum')
            ->postJson("/api/v1/staff/{$staff->service_no}/career-history", $data);

        $response->assertStatus(201)
            ->assertJsonPath('data.field_changed', 'present_rank')
            ->assertJsonPath('data.old_value', 'Corporal')
            ->assertJsonPath('data.new_value', 'Sergeant')
            ->assertJsonPath('data.reason', 'Promotion');

        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
            'reason' => 'Promotion',
        ]);
    }

    public function test_validation_fails_for_invalid_field_changed()
    {
        $user = User::factory()->create();
        $staff = Staff::factory()->create();

        // Grant permission
        \Illuminate\Support\Facades\Gate::define('staff.edit', fn () => true);

        $data = [
            'field_changed' => 'invalid_field',
            'old_value' => 'Old Value',
            'new_value' => 'New Value',
        ];

        $response = $this->actingAs($user, 'sanctum')
            ->postJson("/api/v1/staff/{$staff->service_no}/career-history", $data);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['field_changed']);
    }

    public function test_automatic_career_history_created_when_rank_changes()
    {
        $rank1 = \App\Models\Ranking::factory()->create(['title' => 'Corporal']);
        $rank2 = \App\Models\Ranking::factory()->create(['title' => 'Sergeant']);

        $admin = User::factory()->create();
        $staff = Staff::factory()->create([
            'present_rank' => $rank1->id,
        ]);

        // Grant permission
        \Illuminate\Support\Facades\Gate::define('staff.edit', fn () => true);

        $data = [
            'present_rank' => $rank2->id,
        ];

        $response = $this->actingAs($admin, 'sanctum')
            ->putJson("/api/v1/staff/{$staff->service_no}", $data);

        $response->assertStatus(200);

        // Get the change request that was created for this staff
        $changeRequest = \App\Models\ChangeRequest::where([
            'model_type' => 'App\Models\Staff',
            'model_id' => $staff->id,
        ])->first();

        // Approve the change request - need appropriate permissions
        $approver = User::factory()->create();
        \Illuminate\Support\Facades\Gate::define('change_request.approve', fn () => true);

        $this->actingAs($approver, 'sanctum')
            ->postJson("/api/v1/change-requests/{$changeRequest->id}/approve");

        // Now check that a career history record was created after approval
        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);
    }

    public function test_posting_change_approval_records_posting_movement()
    {
        $state1 = \App\Models\State::factory()->create(['state' => 'Lagos']);
        $state2 = \App\Models\State::factory()->create(['state' => 'Kano']);
        $prison = \App\Models\Prison::factory()->create(['state_id' => $state2->id, 'prison_name' => 'Goron Dutse']);

        $staff = app(\App\Services\StaffService::class)->create([
            'service_no' => 'SVC_MOVE_01',
            'surname' => 'Move',
            'status' => 1,
            'first_name' => 'Staff',
            'posting_category' => 'state',
            'posting_state_id' => $state1->id,
            'command_post_date' => '2021-01-01',
        ]);

        \Illuminate\Support\Facades\Gate::define('staff.edit', fn () => true);
        \Illuminate\Support\Facades\Gate::define('change_request.approve', fn () => true);

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->putJson("/api/v1/staff/{$staff->service_no}", [
                'posting_category' => 'custodial_center',
                'posting_state_id' => $state2->id,
                'prison' => $prison->id,
                'command_post_date' => '2024-02-01',
            ])
            ->assertStatus(200);

        // Nothing changes until approval
        $this->assertSame('state', $staff->fresh()->posting_category);

        $changeRequest = \App\Models\ChangeRequest::where([
            'model_type' => 'App\Models\Staff',
            'model_id' => $staff->id,
        ])->firstOrFail();

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->postJson("/api/v1/change-requests/{$changeRequest->id}/approve")
            ->assertStatus(200);

        $staff->refresh();
        $this->assertSame('custodial_center', $staff->posting_category);
        $this->assertSame($state2->id, (int) $staff->posting_state_id);
        $this->assertSame($prison->id, (int) $staff->prison);
        $this->assertSame('Goron Dutse, Kano', $staff->station);

        $this->assertTrue(\App\Models\StaffPosting::query()->where('service_no', $staff->service_no)->where('posting_category', 'state')->where('status', 'completed')->whereDate('end_date', '2024-02-01')->exists());
        $this->assertDatabaseHas('staff_postings', [
            'service_no' => $staff->service_no,
            'posting_category' => 'custodial_center',
            'prison_id' => $prison->id,
            'status' => 'active',
        ]);
    }

    public function test_custodial_center_must_belong_to_selected_state()
    {
        $state1 = \App\Models\State::factory()->create();
        $state2 = \App\Models\State::factory()->create();
        $prison = \App\Models\Prison::factory()->create(['state_id' => $state2->id]);
        $staff = Staff::factory()->create();

        \Illuminate\Support\Facades\Gate::define('staff.edit', fn () => true);

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->putJson("/api/v1/staff/{$staff->service_no}", [
                'posting_category' => 'custodial_center',
                'posting_state_id' => $state1->id,
                'prison' => $prison->id,
                'command_post_date' => '2024-02-01',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('prison');
    }

    public function test_date_only_posting_change_does_not_create_new_movement()
    {
        $state = \App\Models\State::factory()->create();
        $service = app(\App\Services\StaffService::class);

        $staff = $service->create([
            'service_no' => 'SVC_DATE_01',
            'surname' => 'Date',
            'status' => 1,
            'first_name' => 'Staff',
            'posting_category' => 'state',
            'posting_state_id' => $state->id,
            'command_post_date' => '2021-01-01',
        ]);

        $service->update($staff->id, [
            'posting_category' => 'state',
            'posting_state_id' => $state->id,
            'command_post_date' => '2021-06-15',
        ]);

        $this->assertEquals(1, \App\Models\StaffPosting::where('service_no', $staff->service_no)->count());
        $this->assertTrue(\App\Models\StaffPosting::query()->where('service_no', $staff->service_no)->where('status', 'active')->whereDate('start_date', '2021-06-15')->exists());
    }

    public function test_multiple_changes_create_career_and_posting_records()
    {
        $state1 = \App\Models\State::factory()->create(['state' => 'Lagos State']);
        $state2 = \App\Models\State::factory()->create(['state' => 'Abuja FCT']);

        $rank1 = \App\Models\Ranking::factory()->create(['title' => 'Corporal']);
        $rank2 = \App\Models\Ranking::factory()->create(['title' => 'Sergeant']);

        $staff = app(\App\Services\StaffService::class)->create([
            'service_no' => 'SVC_MULTI_01',
            'surname' => 'Multi',
            'status' => 1,
            'first_name' => 'Staff',
            'present_rank' => $rank1->id,
            'posting_category' => 'state',
            'posting_state_id' => $state1->id,
            'command_post_date' => '2021-01-01',
        ]);

        \Illuminate\Support\Facades\Gate::define('staff.edit', fn () => true);
        \Illuminate\Support\Facades\Gate::define('change_request.approve', fn () => true);

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->putJson("/api/v1/staff/{$staff->service_no}", [
                'present_rank' => $rank2->id,
                'posting_category' => 'state',
                'posting_state_id' => $state2->id,
                'command_post_date' => '2024-01-01',
            ])
            ->assertStatus(200);

        $changeRequest = \App\Models\ChangeRequest::where([
            'model_type' => 'App\Models\Staff',
            'model_id' => $staff->id,
        ])->first();

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->postJson("/api/v1/change-requests/{$changeRequest->id}/approve");

        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);

        // 1 from initial creation + 1 from update; posting moves are tracked in staff_postings
        $this->assertEquals(2, StaffCareer::where('service_no', $staff->service_no)->count());
        $this->assertEquals(2, \App\Models\StaffPosting::where('service_no', $staff->service_no)->count());
    }
}
