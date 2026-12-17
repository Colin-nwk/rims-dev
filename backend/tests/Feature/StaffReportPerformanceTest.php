<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class StaffReportPerformanceTest extends TestCase
{
    use RefreshDatabase;

    private User $actor;

    protected function setUp(): void
    {
        parent::setUp();

        Gate::define('report.view', fn (): bool => true);
        $permission = Permission::create([
            'name' => 'report.view',
            'description' => 'View reports',
            'group' => 'report',
        ]);
        $role = Role::create([
            'name' => 'Report administrator',
            'slug' => 'report-administrator',
            'scopeless' => true,
        ]);
        $role->permissions()->attach($permission);
        $this->actor = User::factory()->create();
        $this->actor->roles()->attach($role);
    }

    /** @param  array<string, mixed>  $criteria */
    private function countStaffQueries(array $criteria): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();

        $this->actingAs($this->actor)->postJson('/api/v1/staff-reports/query', [
            'criteria' => $criteria,
            'include' => ['summary'],
        ])->assertOk();

        $queries = collect(DB::getQueryLog())
            ->filter(fn (array $query): bool => str_contains($query['query'], 'from "staff"'))
            ->count();
        DB::disableQueryLog();

        return $queries;
    }

    public function test_summary_runs_a_fixed_small_number_of_population_queries(): void
    {
        Staff::factory()->count(5)->create(['status' => 1, 'sex' => 'Female']);
        Staff::factory()->count(3)->create(['status' => 0, 'sex' => 'Male']);

        $unfiltered = $this->countStaffQueries([]);
        $filtered = $this->countStaffQueries([
            'sex' => ['Female'],
            'statuses' => [1],
            'search' => 'a',
            'has_email' => true,
        ]);

        $this->assertLessThanOrEqual(10, $unfiltered);
        $this->assertSame($unfiltered, $filtered);
    }

    public function test_summary_counts_match_the_details_population(): void
    {
        Staff::factory()->count(4)->create(['status' => 1, 'is_verified' => true, 'last_login' => now()]);
        Staff::factory()->count(2)->create(['status' => 2, 'is_verified' => false, 'last_login' => null]);
        Staff::factory()->create(['status' => 0, 'is_verified' => false, 'last_login' => null, 'dob' => null]);

        $response = $this->actingAs($this->actor)->postJson('/api/v1/staff-reports/query', [
            'include' => ['summary', 'details'],
        ])->assertOk();

        $response->assertJsonPath('data.summary.total_staff', 7)
            ->assertJsonPath('data.details.pagination.total', 7)
            ->assertJsonPath('data.summary.active_staff', 4)
            ->assertJsonPath('data.summary.inactive_staff', 3)
            ->assertJsonPath('data.summary.verified_staff', 4)
            ->assertJsonPath('data.summary.never_logged_in', 3)
            ->assertJsonPath('data.summary.data_completeness.missing_date_of_birth', 1);
    }

    public function test_empty_population_returns_zero_counts(): void
    {
        $this->actingAs($this->actor)->postJson('/api/v1/staff-reports/query', [
            'include' => ['summary'],
        ])->assertOk()
            ->assertJsonPath('data.summary.total_staff', 0)
            ->assertJsonPath('data.summary.active_staff', 0)
            ->assertJsonPath('data.summary.data_completeness.missing_email', 0);
    }

    public function test_options_are_cached_per_scope(): void
    {
        Staff::factory()->create(['sex' => 'Female']);

        $this->actingAs($this->actor)->getJson('/api/v1/staff-report-options')
            ->assertOk()
            ->assertJsonPath('data.pdf_row_limit', 5000);

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->actingAs($this->actor)->getJson('/api/v1/staff-report-options')->assertOk();
        $staffQueries = collect(DB::getQueryLog())
            ->filter(fn (array $query): bool => str_contains($query['query'], 'from "staff"') || str_contains($query['query'], 'from "staff_details"'))
            ->count();
        DB::disableQueryLog();

        $this->assertSame(0, $staffQueries);
    }

    public function test_pdf_export_over_the_row_limit_is_rejected(): void
    {
        config(['security.staff_report_pdf_row_limit' => 2]);
        Staff::factory()->count(3)->create();

        $this->actingAs($this->actor)->postJson('/api/v1/staff-reports/export', [
            'format' => 'pdf',
            'columns' => ['service_no', 'full_name'],
        ])->assertUnprocessable()->assertJsonValidationErrors('format');

        $this->actingAs($this->actor)->postJson('/api/v1/staff-reports/export', [
            'format' => 'document',
            'columns' => ['service_no', 'full_name'],
        ])->assertOk();
    }
}
