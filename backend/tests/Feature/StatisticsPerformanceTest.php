<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class StatisticsPerformanceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);
    }

    public function test_overview_section_runs_a_bounded_number_of_queries(): void
    {
        Staff::factory()->count(30)->create();

        DB::enableQueryLog();
        $this->getJson('/api/v1/statistics?section=overview&sex=Male')->assertOk();
        $queries = count(DB::getQueryLog());

        $this->assertLessThanOrEqual(15, $queries, "Overview ran {$queries} queries.");
    }

    public function test_age_groups_are_counted_in_one_grouped_query(): void
    {
        Staff::factory()->count(25)->create();

        DB::enableQueryLog();
        $groups = $this->getJson('/api/v1/statistics/age-groups')->assertOk()->json('data');
        $selects = collect(DB::getQueryLog())->pluck('query')->filter(fn (string $sql): bool => str_contains($sql, 'staff'));

        $this->assertTrue(array_is_list($groups));
        $this->assertLessThanOrEqual(2, $selects->count());
    }

    public function test_repeat_requests_are_served_from_cache(): void
    {
        Staff::factory()->count(5)->create();
        $this->getJson('/api/v1/statistics?section=locations')->assertOk();

        DB::enableQueryLog();
        $this->getJson('/api/v1/statistics?section=locations')->assertOk();
        $staffQueries = collect(DB::getQueryLog())->pluck('query')->filter(fn (string $sql): bool => str_contains($sql, '"staff"'));

        $this->assertCount(0, $staffQueries);
    }

    public function test_invalid_filters_are_rejected_with_field_errors(): void
    {
        $this->getJson('/api/v1/statistics?year_from=2020&year_to=2010')
            ->assertStatus(422)
            ->assertJsonPath('errors.year_to.0', 'Appointment Year To must be the same as or later than Appointment Year From.');

        $this->getJson('/api/v1/statistics?section=nope')->assertStatus(422);
        $this->getJson('/api/v1/statistics?age_range=drop table')->assertStatus(422);
    }

    public function test_statistics_require_staff_view_permission(): void
    {
        Gate::define('staff.view', fn () => false);

        $this->getJson('/api/v1/statistics?section=overview')->assertForbidden();
    }
}
