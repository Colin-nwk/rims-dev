<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Prison;
use App\Models\Staff;
use App\Models\StaffPosting;
use App\Models\State;
use App\Models\TrainingInstitute;
use App\Models\User;
use App\Models\Zone;
use App\Services\PostingResolver;
use App\Services\StaffPostingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class StaffPostingMovementTest extends TestCase
{
    use RefreshDatabase;

    public function test_resolver_clears_fields_irrelevant_to_category(): void
    {
        $zone = Zone::factory()->create(['zone' => 'B']);
        $state = State::factory()->create(['zone_id' => $zone->id]);
        $prison = Prison::factory()->create(['state_id' => $state->id]);

        $normalized = app(PostingResolver::class)->normalize(
            ['posting_category' => 'zone', 'zone_id' => $zone->id],
            ['posting_category' => 'custodial_center', 'posting_state_id' => $state->id, 'prison' => $prison->id, 'training_institute_id' => 9]
        );

        $this->assertSame([
            'posting_category' => 'zone',
            'zone_id' => $zone->id,
            'posting_state_id' => null,
            'prison' => null,
            'training_institute_id' => null,
        ], $normalized);
        $this->assertSame('Zone B', app(PostingResolver::class)->label($normalized));
    }

    public function test_resolver_derives_state_and_zone_from_custodial_center(): void
    {
        $zone = Zone::factory()->create();
        $state = State::factory()->create(['state' => 'Kogi', 'zone_id' => $zone->id]);
        $prison = Prison::factory()->create(['state_id' => $state->id, 'prison_name' => 'Koton Karfe']);

        $resolver = app(PostingResolver::class);
        $normalized = $resolver->normalize(['posting_category' => 'custodial_center', 'prison' => $prison->id]);

        $this->assertSame($state->id, $normalized['posting_state_id']);
        $this->assertSame($zone->id, $normalized['zone_id']);
        $this->assertSame('Koton Karfe, Kogi', $resolver->label($normalized));
    }

    public function test_resolver_gives_headquarters_no_state_or_zone(): void
    {
        $zone = Zone::factory()->create();

        $normalized = app(PostingResolver::class)->normalize([
            'posting_category' => 'headquarters',
            'posting_state_id' => 999,
            'zone_id' => $zone->id,
        ]);

        $this->assertNull($normalized['posting_state_id']);
        $this->assertNull($normalized['zone_id']);
        $this->assertSame('National Headquarters', app(PostingResolver::class)->label($normalized));
    }

    public function test_completing_active_posting_clears_current_posting(): void
    {
        $state = State::factory()->create();
        $staff = Staff::factory()->create();
        $service = app(StaffPostingService::class);
        $posting = $service->recordMovement(
            $staff,
            app(PostingResolver::class)->normalize(['posting_category' => 'state', 'posting_state_id' => $state->id]),
            '2024-01-01'
        );

        $service->completePosting($posting, '2024-06-01');

        $staff->refresh();
        $this->assertNull($staff->posting_category);
        $this->assertNull($staff->posting_state_id);
        $this->assertNull($staff->station);
    }

    public function test_deleting_active_posting_falls_back_to_other_active_posting(): void
    {
        $state = State::factory()->create(['state' => 'Kwara']);
        $staff = Staff::factory()->create();
        $other = StaffPosting::create([
            'service_no' => $staff->service_no,
            'posting_category' => 'state',
            'state_id' => $state->id,
            'station_name' => 'Kwara Command',
            'start_date' => '2023-01-01',
            'status' => 'active',
        ]);
        $current = StaffPosting::create([
            'service_no' => $staff->service_no,
            'posting_category' => 'headquarters',
            'station_name' => 'National Headquarters',
            'start_date' => '2024-01-01',
            'status' => 'active',
        ]);

        app(StaffPostingService::class)->delete($current->id);

        $staff->refresh();
        $this->assertSame('state', $staff->posting_category);
        $this->assertSame($state->id, (int) $staff->posting_state_id);
        $this->assertSame('Kwara Command', $staff->station);
        $this->assertTrue($other->fresh()->status === 'active');
    }

    public function test_postings_list_filters_by_category_state_prison_and_institute(): void
    {
        $state = State::factory()->create();
        $otherState = State::factory()->create();
        $prison = Prison::factory()->create(['state_id' => $state->id]);
        $institute = TrainingInstitute::create(['name' => 'Staff College', 'status' => true]);
        $staff = Staff::factory()->create();

        $stateCommand = StaffPosting::create([
            'service_no' => $staff->service_no,
            'posting_category' => 'state',
            'state_id' => $state->id,
            'station_name' => 'State Command',
            'start_date' => '2024-01-01',
            'status' => 'completed',
        ]);
        $otherStateCommand = StaffPosting::create([
            'service_no' => $staff->service_no,
            'posting_category' => 'state',
            'state_id' => $otherState->id,
            'station_name' => 'Other State Command',
            'start_date' => '2024-01-01',
            'status' => 'completed',
        ]);
        $center = StaffPosting::create([
            'service_no' => $staff->service_no,
            'posting_category' => 'custodial_center',
            'state_id' => $state->id,
            'prison_id' => $prison->id,
            'station_name' => 'Center',
            'start_date' => '2024-02-01',
            'status' => 'completed',
        ]);
        $special = StaffPosting::create([
            'service_no' => $staff->service_no,
            'posting_category' => 'special_institute',
            'training_institute_id' => $institute->id,
            'station_name' => 'Institute',
            'start_date' => '2024-03-01',
            'status' => 'active',
        ]);

        $service = app(StaffPostingService::class);
        $ids = fn (array $filters) => $service->allWithRelationships($filters)->pluck('id')->sort()->values()->all();

        $this->assertSame([$stateCommand->id, $otherStateCommand->id], $ids(['posting_category' => 'state']));
        $this->assertSame([$stateCommand->id, $center->id], $ids(['posting_state_id' => $state->id]));
        $this->assertSame([$center->id], $ids(['posting_category' => 'custodial_center', 'prison' => $prison->id]));
        $this->assertSame([$special->id], $ids(['training_institute_id' => $institute->id]));
        $this->assertSame(
            [$stateCommand->id, $otherStateCommand->id, $center->id, $special->id],
            $ids(['search' => $staff->surname])
        );
        $this->assertSame([], $ids(['search' => 'no-such-staff-name']));
    }

    public function test_headquarters_pseudo_state_migration_clears_references(): void
    {
        $hq = State::factory()->create(['state' => 'National Headquarters']);
        $real = State::factory()->create();
        $hqStaff = Staff::factory()->create(['posting_category' => 'headquarters', 'posting_state_id' => $hq->id, 'zone_id' => 2]);
        $legacyStaff = Staff::factory()->create(['posting_category' => 'state', 'posting_state_id' => $hq->id]);
        $stateStaff = Staff::factory()->create(['posting_category' => 'state', 'posting_state_id' => $real->id]);
        $posting = StaffPosting::create(['service_no' => $hqStaff->service_no, 'posting_category' => 'headquarters', 'state_id' => $hq->id, 'status' => 'active']);

        (require database_path('migrations/2026_12_02_100000_remove_headquarters_pseudo_state.php'))->up();

        $this->assertDatabaseMissing('states', ['id' => $hq->id]);
        $this->assertNull($hqStaff->fresh()->posting_state_id);
        $this->assertNull($hqStaff->fresh()->zone_id);
        $this->assertSame('headquarters', $legacyStaff->fresh()->posting_category);
        $this->assertSame($real->id, (int) $stateStaff->fresh()->posting_state_id);
        $this->assertNull($posting->fresh()->state_id);
    }

    public function test_reference_data_cleanup_normalises_origin_and_clears_stale_institutes(): void
    {
        State::factory()->create(['state' => 'Borno']);
        State::factory()->create(['state' => 'F.C.T.']);
        $institute = TrainingInstitute::create(['name' => 'Borstal Kaduna', 'status' => true]);
        $borno = Staff::factory()->create(['state_of_origin' => 'BORNO', 'posting_category' => 'state', 'training_institute_id' => $institute->id]);
        $fct = Staff::factory()->create(['state_of_origin' => 'FCT']);
        $unknown = Staff::factory()->create(['state_of_origin' => 'ATLANTIS']);
        $posted = Staff::factory()->create(['posting_category' => 'special_institute', 'training_institute_id' => $institute->id]);

        (require database_path('migrations/2026_12_02_100100_clean_staff_reference_data.php'))->up();

        $this->assertSame('Borno', $borno->fresh()->state_of_origin);
        $this->assertSame('F.C.T.', $fct->fresh()->state_of_origin);
        $this->assertSame('ATLANTIS', $unknown->fresh()->state_of_origin);
        $this->assertNull($borno->fresh()->training_institute_id);
        $this->assertSame($institute->id, (int) $posted->fresh()->training_institute_id);
    }

    public function test_resolver_returns_null_without_category(): void
    {
        $this->assertNull(app(PostingResolver::class)->normalize(['zone_id' => 1]));
    }

    public function test_approved_add_posting_closes_previous_and_updates_staff(): void
    {
        $state = State::factory()->create(['state' => 'Kano']);
        $institute = TrainingInstitute::create(['name' => 'Correctional staff college', 'status' => true]);
        $staff = Staff::factory()->create();

        app(StaffPostingService::class)->recordMovement(
            $staff,
            app(PostingResolver::class)->normalize(['posting_category' => 'state', 'posting_state_id' => $state->id]),
            '2020-01-01'
        );

        Gate::define('staff-posting.create', fn () => true);
        Gate::define('change_request.approve', fn () => true);

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->postJson('/api/v1/staff-postings', [
                'service_no' => $staff->service_no,
                'posting_category' => 'special_institute',
                'training_institute_id' => $institute->id,
                'start_date' => '2024-09-01',
                'status' => 'active',
                'reason' => 'Instructor posting',
            ])
            ->assertStatus(201);

        $changeRequest = ChangeRequest::query()->where('model_type', StaffPosting::class)->latest('id')->firstOrFail();

        $this->actingAs(User::factory()->create(), 'sanctum')
            ->postJson("/api/v1/change-requests/{$changeRequest->id}/approve")
            ->assertStatus(200);

        $staff->refresh();
        $this->assertSame('special_institute', $staff->posting_category);
        $this->assertSame($institute->id, (int) $staff->training_institute_id);
        $this->assertNull($staff->posting_state_id);
        $this->assertSame('Correctional staff college', $staff->station);

        $this->assertTrue(StaffPosting::query()
            ->where('service_no', $staff->service_no)
            ->where('state_id', $state->id)
            ->where('status', 'completed')
            ->whereDate('end_date', '2024-09-01')
            ->exists());
        $this->assertTrue(StaffPosting::query()
            ->where('service_no', $staff->service_no)
            ->where('posting_category', 'special_institute')
            ->where('status', 'active')
            ->where('reason', 'Instructor posting')
            ->exists());
        $this->assertSame(1, StaffPosting::query()->where('service_no', $staff->service_no)->where('status', 'active')->count());
    }

    public function test_historical_posting_does_not_change_current_posting(): void
    {
        $state = State::factory()->create();
        $staff = Staff::factory()->create(['posting_category' => 'headquarters']);

        app(StaffPostingService::class)->create([
            'service_no' => $staff->service_no,
            'posting_category' => 'state',
            'posting_state_id' => $state->id,
            'start_date' => '2010-01-01',
            'end_date' => '2012-01-01',
            'status' => 'completed',
        ]);

        $this->assertSame('headquarters', $staff->fresh()->posting_category);
        $this->assertTrue(StaffPosting::query()->where('service_no', $staff->service_no)->where('status', 'completed')->exists());
    }

    public function test_state_login_rejects_staff_without_posting_state(): void
    {
        $state = State::factory()->create();
        $zone = Zone::factory()->create();
        $staff = Staff::factory()->create([
            'posting_category' => 'zone',
            'zone_id' => $zone->id,
            'posting_state_id' => null,
            'password' => 'secret123',
            'status' => 1,
        ]);

        $this->postJson('/api/v1/staff/state/login', [
            'service_no' => $staff->service_no,
            'password' => 'secret123',
            'state' => $state->id,
        ])->assertStatus(403);
    }

    public function test_staff_user_can_request_own_posting_change_for_approval(): void
    {
        $state = State::factory()->create();
        $staff = Staff::factory()->create(['status' => 1]);

        $this->actingAs($staff, 'sanctum')
            ->putJson("/api/v1/staff/{$staff->service_no}", [
                'posting_category' => 'state',
                'posting_state_id' => $state->id,
                'command_post_date' => '2025-02-01',
            ])
            ->assertStatus(200);

        $changeRequest = ChangeRequest::query()
            ->where('model_type', Staff::class)
            ->where('model_id', $staff->id)
            ->firstOrFail();

        $this->assertSame('PENDING', $changeRequest->status);
        $this->assertSame('state', $changeRequest->data['posting_category']);
        $this->assertEquals($state->id, $changeRequest->data['posting_state_id']);
        $this->assertNull($staff->fresh()->posting_category);
    }
}
