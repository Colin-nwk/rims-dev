<?php

namespace Tests\Unit;

use App\Models\Directorate;
use App\Models\Staff;
use App\Models\Status;
use App\Models\TrainingInstitute;
use App\Models\WorkDistribution;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StaffModelTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_lookup_relationships_resolve_correctly(): void
    {
        $workDistribution = WorkDistribution::query()->create([
            'name' => 'General duty',
            'status' => true,
        ]);
        $trainingInstitute = TrainingInstitute::query()->create([
            'name' => 'Correctional academy Ijebu Igbo',
            'status' => true,
        ]);
        $directorate = Directorate::query()->create([
            'name' => 'Human resource',
            'status' => true,
        ]);
        $staffStatus = Status::query()->create([
            'name' => 'Retirement',
            'status' => true,
        ]);

        $staff = Staff::factory()->create([
            'work_distribution_id' => $workDistribution->id,
            'training_institute_id' => $trainingInstitute->id,
            'directorate_id' => $directorate->id,
            'staff_status_id' => $staffStatus->id,
        ]);

        $this->assertSame($workDistribution->id, $staff->workDistribution?->id);
        $this->assertSame($trainingInstitute->id, $staff->trainingInstitute?->id);
        $this->assertSame($directorate->id, $staff->directorate?->id);
        $this->assertSame($staffStatus->id, $staff->staffStatus?->id);
    }

    public function test_creating_staff_with_rank_creates_initial_career_history()
    {
        $rank = \App\Models\Ranking::factory()->create(['title' => 'Corporal']);

        $staff = Staff::factory()->create([
            'present_rank' => $rank->id,
        ]);

        // Check that an initial career history record was created
        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => null,
            'new_value' => 'Corporal',
            'reason' => 'Initial rank assignment',
        ]);
    }

    public function test_creating_staff_with_posting_records_initial_posting_history()
    {
        $state = \App\Models\State::factory()->create(['state' => 'Lagos State']);

        $staff = app(\App\Services\StaffService::class)->create([
            'service_no' => 'SVC_POST_CREATE',
            'surname' => 'Test',
            'status' => 1,
            'first_name' => 'Staff',
            'posting_category' => 'state',
            'posting_state_id' => $state->id,
            'command_post_date' => '2022-01-10',
        ]);

        $this->assertSame('state', $staff->posting_category);
        $this->assertDatabaseHas('staff_postings', [
            'service_no' => $staff->service_no,
            'posting_category' => 'state',
            'state_id' => $state->id,
            'station_name' => 'Lagos State Command',
            'status' => 'active',
            'reason' => 'Initial posting',
        ]);
        $this->assertDatabaseMissing('staff_careers', ['service_no' => $staff->service_no]);
    }

    public function test_creating_staff_with_rank_and_posting_creates_career_and_posting_history()
    {
        $rank = \App\Models\Ranking::factory()->create(['title' => 'Sergeant']);

        $staff = app(\App\Services\StaffService::class)->create([
            'service_no' => 'SVC_POST_RANK',
            'surname' => 'Test',
            'status' => 1,
            'first_name' => 'Staff',
            'present_rank' => $rank->id,
            'posting_category' => 'headquarters',
            'command_post_date' => '2022-01-10',
        ]);

        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'new_value' => 'Sergeant',
        ]);
        $this->assertEquals(1, \App\Models\StaffCareer::where('service_no', $staff->service_no)->count());
        $this->assertDatabaseHas('staff_postings', [
            'service_no' => $staff->service_no,
            'posting_category' => 'headquarters',
            'station_name' => 'National Headquarters',
            'status' => 'active',
        ]);
    }

    public function test_updating_hook_creates_career_history()
    {
        $rank1 = \App\Models\Ranking::factory()->create(['title' => 'Corporal']);
        $rank2 = \App\Models\Ranking::factory()->create(['title' => 'Sergeant']);

        $staff = Staff::factory()->create([
            'present_rank' => $rank1->id,
        ]);

        // Update the rank directly
        $staff->update([
            'present_rank' => $rank2->id,
        ]);

        // Check that a career history record was created for the update
        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
            'reason' => 'Rank update',
        ]);
    }

    public function test_updating_rank_and_posting_records_career_and_posting_movement()
    {
        $rank1 = \App\Models\Ranking::factory()->create(['title' => 'Corporal']);
        $rank2 = \App\Models\Ranking::factory()->create(['title' => 'Sergeant']);
        $state1 = \App\Models\State::factory()->create(['state' => 'Lagos State']);
        $state2 = \App\Models\State::factory()->create(['state' => 'Kano State']);
        $service = app(\App\Services\StaffService::class);

        $staff = $service->create([
            'service_no' => 'SVC_POST_UPDATE',
            'surname' => 'Test',
            'status' => 1,
            'first_name' => 'Staff',
            'present_rank' => $rank1->id,
            'posting_category' => 'state',
            'posting_state_id' => $state1->id,
            'command_post_date' => '2020-01-01',
        ]);
        \App\Models\StaffCareer::where('service_no', $staff->service_no)->delete();

        $service->update($staff->id, [
            'present_rank' => $rank2->id,
            'posting_category' => 'state',
            'posting_state_id' => $state2->id,
            'command_post_date' => '2024-03-01',
        ]);

        $this->assertDatabaseHas('staff_careers', [
            'service_no' => $staff->service_no,
            'field_changed' => 'present_rank',
            'old_value' => 'Corporal',
            'new_value' => 'Sergeant',
        ]);
        $this->assertEquals(1, \App\Models\StaffCareer::where('service_no', $staff->service_no)->count());

        $this->assertTrue(\App\Models\StaffPosting::query()->where('service_no', $staff->service_no)->where('state_id', $state1->id)->where('status', 'completed')->whereDate('end_date', '2024-03-01')->exists());
        $this->assertTrue(\App\Models\StaffPosting::query()->where('service_no', $staff->service_no)->where('state_id', $state2->id)->where('status', 'active')->whereDate('start_date', '2024-03-01')->exists());
        $this->assertSame($state2->id, (int) $staff->fresh()->posting_state_id);
    }
}
