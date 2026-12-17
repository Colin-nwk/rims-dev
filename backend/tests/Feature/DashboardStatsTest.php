<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Directorate;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\State;
use App\Models\User;
use App\Models\WorkDistribution;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class DashboardStatsTest extends TestCase
{
    use RefreshDatabase;

    /**
     * An admin whose role grants exactly these permissions (real roles, no gate overrides).
     *
     * @param  array<int, string>  $permissions
     * @param  array<string, mixed>  $roleScope
     */
    private function adminWith(array $permissions, array $roleScope = ['scopeless' => true]): User
    {
        $admin = User::factory()->create();
        // UserFactory makes every user a super-admin; start from no roles so only these permissions apply
        $admin->roles()->detach();
        $role = Role::create(array_merge([
            'name' => 'Role '.$admin->id,
            'slug' => 'role-'.$admin->id,
        ], $roleScope));
        foreach ($permissions as $permission) {
            $role->permissions()->attach(Permission::firstOrCreate(['name' => $permission]));
        }
        $admin->roles()->attach($role);

        return $admin;
    }

    public function test_staff_accounts_cannot_read_the_admin_dashboard(): void
    {
        $this->actingAs(Staff::factory()->create(), 'sanctum');

        $this->getJson('/api/v1/dashboard')->assertForbidden();
    }

    public function test_sections_follow_permissions_even_when_the_cache_was_filled_by_someone_with_more_access(): void
    {
        $fullAccess = $this->adminWith(['staff.view', 'user.view', 'change_request.view_all']);
        $staffOnly = $this->adminWith(['staff.view']);

        $this->actingAs($fullAccess, 'sanctum');
        $full = $this->getJson('/api/v1/dashboard')->assertOk()->json('data');
        $this->assertArrayHasKey('users', $full);
        $this->assertArrayHasKey('change_requests', $full);
        $this->assertTrue(Cache::has('dashboard:figures'));

        $this->app['auth']->forgetGuards();
        $this->actingAs($staffOnly, 'sanctum');
        $limited = $this->getJson('/api/v1/dashboard')->assertOk()->json('data');

        $this->assertArrayHasKey('staff', $limited);
        $this->assertArrayHasKey('staff_distributions', $limited);
        $this->assertArrayNotHasKey('users', $limited);
        $this->assertArrayNotHasKey('change_requests', $limited);
    }

    public function test_admin_without_staff_view_gets_no_staff_figures(): void
    {
        $this->actingAs($this->adminWith(['user.view']), 'sanctum');

        $stats = $this->getJson('/api/v1/dashboard')->assertOk()->json('data');

        $this->assertArrayNotHasKey('staff', $stats);
        $this->assertArrayNotHasKey('staff_distributions', $stats);
        $this->assertArrayHasKey('users', $stats);
        $this->assertArrayHasKey('zones', $stats);
    }

    public function test_pending_count_is_live_after_an_approval(): void
    {
        $admin = $this->adminWith(['change_request.view_all', 'change_request.approve']);
        $changeRequest = ChangeRequest::factory()->create([
            'type' => 'CREATE',
            'data' => ['service_no' => 'SVC_DASH_1', 'surname' => 'Dash', 'first_name' => 'Board', 'status' => 1],
        ]);
        ChangeRequest::factory()->create();

        $this->actingAs($admin, 'sanctum');
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.change_requests.pending', 2);

        $this->postJson("/api/v1/change-requests/{$changeRequest->id}/approve")->assertOk();

        $this->getJson('/api/v1/dashboard')
            ->assertOk()
            ->assertJsonPath('data.change_requests.pending', 1)
            ->assertJsonPath('data.change_requests.approved', 1)
            ->assertJsonPath('data.change_requests.total', 2);
    }

    public function test_scoped_approver_counts_match_their_approvals_list(): void
    {
        $lagos = State::factory()->create(['state' => 'Lagos']);
        $kano = State::factory()->create(['state' => 'Kano']);
        $lagosStaff = Staff::factory()->create(['posting_state_id' => $lagos->id]);
        $kanoStaff = Staff::factory()->create(['posting_state_id' => $kano->id]);

        foreach ([$lagosStaff, $lagosStaff, $kanoStaff] as $staff) {
            ChangeRequest::factory()->create([
                'model_type' => Staff::class,
                'model_id' => $staff->id,
                'service_no' => $staff->service_no,
                'type' => 'UPDATE',
                'data' => ['department' => 'Records'],
            ]);
        }

        $this->actingAs($this->adminWith(['change_request.view_all'], ['state_id' => $lagos->id]), 'sanctum');

        $dashboardPending = $this->getJson('/api/v1/dashboard')->assertOk()->json('data.change_requests.pending');
        $listPending = $this->getJson('/api/v1/change-requests?status=PENDING&per_page=1&summary=1')->assertOk()->json('data.total');

        $this->assertSame(2, $dashboardPending);
        $this->assertSame($listPending, $dashboardPending);
    }

    public function test_query_count_does_not_grow_with_staff(): void
    {
        $admin = $this->adminWith(['staff.view', 'user.view', 'change_request.view_all']);
        $this->actingAs($admin, 'sanctum');
        $distribution = WorkDistribution::query()->create(['name' => 'General duty', 'status' => true]);

        $count = function (): int {
            Cache::flush();
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/v1/dashboard')->assertOk();
            $queries = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $queries;
        };

        Staff::factory()->count(2)->create(['work_distribution_id' => $distribution->id]);
        $few = $count();

        Staff::factory()->count(15)->create(['work_distribution_id' => $distribution->id]);
        $many = $count();

        $this->assertLessThanOrEqual($few, $many, "Dashboard ran {$few} queries for 2 staff but {$many} for 17.");
    }

    public function test_cached_figures_skip_the_heavy_queries(): void
    {
        $this->actingAs($this->adminWith(['staff.view']), 'sanctum');
        $this->getJson('/api/v1/dashboard')->assertOk();

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson('/api/v1/dashboard')->assertOk();
        $staffQueries = collect(DB::getQueryLog())->filter(fn (array $query) => str_contains($query['query'], 'from `staff`') || str_contains($query['query'], 'from "staff"'));
        DB::disableQueryLog();

        $this->assertCount(0, $staffQueries);
    }

    public function test_distributions_count_missing_and_deleted_lookups_as_unassigned(): void
    {
        $this->actingAs($this->adminWith(['staff.view']), 'sanctum');

        $medical = Directorate::query()->create(['name' => 'Medical', 'status' => true]);
        $deleted = Directorate::query()->create(['name' => 'Disbanded', 'status' => true]);

        Staff::factory()->count(2)->create(['directorate_id' => $medical->id]);
        Staff::factory()->create(['directorate_id' => $deleted->id]);
        Staff::factory()->create(['directorate_id' => null]);
        $deleted->delete();

        $this->getJson('/api/v1/dashboard')
            ->assertOk()
            ->assertJsonPath('data.staff_distributions.directorates', [
                'Medical' => 2,
                'Unassigned' => 2,
            ])
            ->assertJsonPath('data.staff.total', 4);
    }
}
