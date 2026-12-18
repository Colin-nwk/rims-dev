<?php

namespace Tests\Feature;

use App\Models\Ranking;
use App\Models\Staff;
use App\Models\StaffDetail;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use App\Models\Status;
use App\Services\StatisticsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StatisticsServiceTest extends TestCase
{
    use RefreshDatabase;

    protected StatisticsService $service;

    protected function setUp(): void
    {
        parent::setUp();
        $this->service = new StatisticsService;
    }

    public function test_get_all_returns_expected_structure(): void
    {
        Staff::factory()->count(5)->create();

        $result = $this->service->getAll();

        $this->assertArrayHasKey('overview', $result);
        $this->assertArrayHasKey('gender', $result);
        $this->assertArrayHasKey('marital_status', $result);
        $this->assertArrayHasKey('state_of_origin', $result);
        $this->assertArrayHasKey('posting_state', $result);
        $this->assertArrayHasKey('posting_category', $result);
        $this->assertArrayNotHasKey('present_command', $result);
        $this->assertArrayHasKey('present_rank', $result);
        $this->assertArrayHasKey('level', $result);
        $this->assertArrayHasKey('department', $result);
        $this->assertArrayHasKey('education_type', $result);
        $this->assertArrayHasKey('staff_status', $result);
        $this->assertArrayHasKey('appointment_by_year', $result);
        $this->assertArrayHasKey('appointment_by_month', $result);
    }

    public function test_get_all_overview_shows_correct_totals(): void
    {
        Staff::factory()->count(10)->create();

        $result = $this->service->getAll();

        $this->assertEquals(10, $result['overview']['total_staff']);
    }

    public function test_gender_distribution_calculates_percentages(): void
    {
        Staff::factory()->count(3)->create(['sex' => 'Male']);
        Staff::factory()->count(2)->create(['sex' => 'Female']);

        $result = $this->service->getGenderStats();

        $maleStats = collect($result)->firstWhere('label', 'Male');
        $femaleStats = collect($result)->firstWhere('label', 'Female');

        $this->assertEquals(3, $maleStats['count']);
        $this->assertEquals(60, $maleStats['percentage']);
        $this->assertEquals(2, $femaleStats['count']);
        $this->assertEquals(40, $femaleStats['percentage']);
    }

    public function test_filter_by_state_of_origin(): void
    {
        Staff::factory()->count(3)->create(['state_of_origin' => 'Lagos']);
        Staff::factory()->count(2)->create(['state_of_origin' => 'Kano']);

        $result = $this->service->getAll(['state_of_origin' => 'Lagos']);

        $this->assertEquals(3, $result['overview']['total_staff']);
    }

    public function test_filter_by_sex(): void
    {
        Staff::factory()->count(4)->create(['sex' => 'Male']);
        Staff::factory()->count(6)->create(['sex' => 'Female']);

        $result = $this->service->getAll(['sex' => 'Female']);

        $this->assertEquals(6, $result['overview']['total_staff']);
    }

    public function test_filter_by_year_range(): void
    {
        Staff::factory()->create(['date_of_first_appointment' => '2020-01-15']);
        Staff::factory()->create(['date_of_first_appointment' => '2021-06-20']);
        Staff::factory()->create(['date_of_first_appointment' => '2022-03-10']);
        Staff::factory()->create(['date_of_first_appointment' => '2023-12-01']);

        $result = $this->service->getAll(['year_from' => 2021, 'year_to' => 2022]);

        $this->assertEquals(2, $result['overview']['total_staff']);
    }

    public function test_marital_status_distribution(): void
    {
        $staff1 = Staff::factory()->create();
        $staff2 = Staff::factory()->create();
        $staff3 = Staff::factory()->create();

        StaffDetail::factory()->create(['service_no' => $staff1->service_no, 'marital_status' => 'Married']);
        StaffDetail::factory()->create(['service_no' => $staff2->service_no, 'marital_status' => 'Single']);
        StaffDetail::factory()->create(['service_no' => $staff3->service_no, 'marital_status' => 'Married']);

        $result = $this->service->getMaritalStatusStats();

        $marriedStats = collect($result)->firstWhere('label', 'Married');
        $singleStats = collect($result)->firstWhere('label', 'Single');

        $this->assertEquals(2, $marriedStats['count']);
        $this->assertEquals(1, $singleStats['count']);
    }

    public function test_appointment_trends_returns_correct_structure(): void
    {
        Staff::factory()->create(['date_of_first_appointment' => '2020-05-15']);
        Staff::factory()->create(['date_of_first_appointment' => '2021-08-20']);

        $result = $this->service->getAppointmentTrends();

        $this->assertArrayHasKey('by_year', $result);
        $this->assertArrayHasKey('by_month', $result);
        $this->assertArrayHasKey('by_state_origin_year', $result);
        $this->assertArrayHasKey('summary', $result);
        $this->assertArrayHasKey('with_date', $result['summary']);
        $this->assertArrayHasKey('without_date', $result['summary']);
        $this->assertArrayHasKey('earliest', $result['summary']);
        $this->assertArrayHasKey('latest', $result['summary']);
    }

    public function test_level_distribution_formats_correctly(): void
    {
        Staff::factory()->create(['level' => 8]);
        Staff::factory()->create(['level' => 12]);
        Staff::factory()->create(['level' => 8]);

        $result = $this->service->getAll();

        $level8Stats = collect($result['level'])->firstWhere('label', 'GL-8');

        $this->assertNotNull($level8Stats);
        $this->assertEquals(2, $level8Stats['count']);
    }

    public function test_empty_database_returns_zero_counts(): void
    {
        $result = $this->service->getAll();

        $this->assertEquals(0, $result['overview']['total_staff']);
        $this->assertEquals(0, $result['overview']['staff_with_details']);
        $this->assertEquals(0, $result['overview']['education_records']);
    }

    public function test_multiple_filters_apply_together(): void
    {
        Staff::factory()->create(['sex' => 'Male', 'state_of_origin' => 'Lagos', 'status' => 1]);
        Staff::factory()->create(['sex' => 'Male', 'state_of_origin' => 'Kano', 'status' => 1]);
        Staff::factory()->create(['sex' => 'Female', 'state_of_origin' => 'Lagos', 'status' => 1]);
        Staff::factory()->create(['sex' => 'Male', 'state_of_origin' => 'Lagos', 'status' => 0]);

        $result = $this->service->getAll([
            'sex' => 'Male',
            'state_of_origin' => 'Lagos',
            'status' => 1,
        ]);

        $this->assertEquals(1, $result['overview']['total_staff']);
    }

    public function test_appointment_trends_filters_by_sex(): void
    {
        Staff::factory()->create(['sex' => 'Female', 'date_of_first_appointment' => '2020-05-15']);
        Staff::factory()->create(['sex' => 'Female', 'date_of_first_appointment' => '2021-03-20']);
        Staff::factory()->create(['sex' => 'Male', 'date_of_first_appointment' => '2020-08-10']);

        $result = $this->service->getAppointmentTrends(['sex' => 'Female']);

        $this->assertEquals(2, $result['summary']['with_date']);
        $this->assertCount(2, $result['by_year']); // 2020 and 2021
    }

    public function test_appointment_trends_filters_by_state_of_origin(): void
    {
        Staff::factory()->create(['state_of_origin' => 'Lagos', 'date_of_first_appointment' => '2020-01-15']);
        Staff::factory()->create(['state_of_origin' => 'Lagos', 'date_of_first_appointment' => '2021-06-20']);
        Staff::factory()->create(['state_of_origin' => 'Kano', 'date_of_first_appointment' => '2020-03-10']);

        $result = $this->service->getAppointmentTrends(['state_of_origin' => 'Lagos']);

        $this->assertEquals(2, $result['summary']['with_date']);
    }

    public function test_gender_stats_filters_by_state_of_origin(): void
    {
        Staff::factory()->create(['sex' => 'Male', 'state_of_origin' => 'Lagos']);
        Staff::factory()->create(['sex' => 'Female', 'state_of_origin' => 'Lagos']);
        Staff::factory()->create(['sex' => 'Male', 'state_of_origin' => 'Kano']);

        $result = $this->service->getGenderStats(['state_of_origin' => 'Lagos']);

        $maleStats = collect($result)->firstWhere('label', 'Male');
        $femaleStats = collect($result)->firstWhere('label', 'Female');

        $this->assertEquals(1, $maleStats['count']);
        $this->assertEquals(1, $femaleStats['count']);
        $this->assertEquals(50, $maleStats['percentage']);
    }

    public function test_gender_stats_filters_by_year_range(): void
    {
        Staff::factory()->create(['sex' => 'Male', 'date_of_first_appointment' => '2019-01-01']);
        Staff::factory()->create(['sex' => 'Male', 'date_of_first_appointment' => '2020-06-15']);
        Staff::factory()->create(['sex' => 'Female', 'date_of_first_appointment' => '2020-08-20']);
        Staff::factory()->create(['sex' => 'Female', 'date_of_first_appointment' => '2022-03-10']);

        $result = $this->service->getGenderStats(['year_from' => 2020, 'year_to' => 2021]);

        $maleStats = collect($result)->firstWhere('label', 'Male');
        $femaleStats = collect($result)->firstWhere('label', 'Female');

        $this->assertEquals(1, $maleStats['count']);
        $this->assertEquals(1, $femaleStats['count']);
    }

    public function test_marital_status_stats_filters_by_sex(): void
    {
        $maleStaff1 = Staff::factory()->create(['sex' => 'Male']);
        $maleStaff2 = Staff::factory()->create(['sex' => 'Male']);
        $femaleStaff = Staff::factory()->create(['sex' => 'Female']);

        StaffDetail::factory()->create(['service_no' => $maleStaff1->service_no, 'marital_status' => 'Married']);
        StaffDetail::factory()->create(['service_no' => $maleStaff2->service_no, 'marital_status' => 'Single']);
        StaffDetail::factory()->create(['service_no' => $femaleStaff->service_no, 'marital_status' => 'Married']);

        $result = $this->service->getMaritalStatusStats(['sex' => 'Male']);

        $marriedStats = collect($result)->firstWhere('label', 'Married');
        $singleStats = collect($result)->firstWhere('label', 'Single');

        $this->assertEquals(1, $marriedStats['count']);
        $this->assertEquals(1, $singleStats['count']);
    }

    public function test_rank_stats_filters_by_state_of_origin(): void
    {
        Staff::factory()->create(['present_rank' => 'ASP', 'state_of_origin' => 'Lagos']);
        Staff::factory()->create(['present_rank' => 'DSP', 'state_of_origin' => 'Lagos']);
        Staff::factory()->create(['present_rank' => 'ASP', 'state_of_origin' => 'Kano']);

        $result = $this->service->getRankStats(['state_of_origin' => 'Lagos']);

        $aspStats = collect($result)->firstWhere('label', 'ASP');
        $dspStats = collect($result)->firstWhere('label', 'DSP');

        $this->assertEquals(1, $aspStats['count']);
        $this->assertEquals(1, $dspStats['count']);
    }

    public function test_state_of_origin_stats_filters_by_sex(): void
    {
        Staff::factory()->create(['state_of_origin' => 'Lagos', 'sex' => 'Male']);
        Staff::factory()->create(['state_of_origin' => 'Lagos', 'sex' => 'Female']);
        Staff::factory()->create(['state_of_origin' => 'Kano', 'sex' => 'Male']);

        $result = $this->service->getStateOfOriginStats(['sex' => 'Male']);

        $lagosStats = collect($result)->firstWhere('label', 'Lagos');
        $kanoStats = collect($result)->firstWhere('label', 'Kano');

        $this->assertEquals(1, $lagosStats['count']);
        $this->assertEquals(1, $kanoStats['count']);
    }

    public function test_posting_state_stats_filters_by_department(): void
    {
        $state = \App\Models\State::factory()->create(['state' => 'Niger']);
        Staff::factory()->count(2)->create(['department' => 'Operations', 'posting_state_id' => $state->id]);
        Staff::factory()->create(['department' => 'Admin', 'posting_state_id' => $state->id]);
        Staff::factory()->create(['department' => 'Operations', 'posting_state_id' => null]);

        $result = $this->service->getPostingStateStats(['department' => 'Operations']);

        $this->assertEquals(2, collect($result)->firstWhere('label', 'Niger')['count']);
        $this->assertNull(collect($result)->firstWhere('label', 'Unassigned'));
    }

    public function test_posting_category_distribution_and_filter(): void
    {
        Staff::factory()->count(2)->create(['posting_category' => 'headquarters']);
        Staff::factory()->create(['posting_category' => 'special_institute']);
        Staff::factory()->create(['posting_category' => null]);

        $result = collect($this->service->getPostingCategoryStats());

        $this->assertEquals(2, $result->firstWhere('label', 'National Headquarters')['count']);
        $this->assertEquals(1, $result->firstWhere('label', 'Special Institute')['count']);
        $this->assertEquals(1, $result->firstWhere('label', 'Not Posted')['count']);

        $this->assertEquals(2, collect($this->service->getGenderStats(['posting_category' => 'headquarters']))->sum('count'));
        $this->assertEquals(1, collect($this->service->getGenderStats(['posting_category' => 'none']))->sum('count'));
    }

    public function test_filters_combine_across_all_parameters(): void
    {
        Staff::factory()->create([
            'sex' => 'Female',
            'state_of_origin' => 'Lagos',
            'department' => 'Operations',
            'level' => 10,
            'status' => 1,
            'date_of_first_appointment' => '2021-05-15',
        ]);
        Staff::factory()->create([
            'sex' => 'Female',
            'state_of_origin' => 'Lagos',
            'department' => 'Operations',
            'level' => 10,
            'status' => 1,
            'date_of_first_appointment' => '2022-03-20',
        ]);
        Staff::factory()->create([
            'sex' => 'Male',
            'state_of_origin' => 'Lagos',
            'department' => 'Operations',
            'level' => 10,
            'status' => 1,
            'date_of_first_appointment' => '2021-08-10',
        ]);

        $result = $this->service->getAppointmentTrends([
            'sex' => 'Female',
            'state_of_origin' => 'Lagos',
            'department' => 'Operations',
            'level' => 10,
            'status' => 1,
            'year_from' => 2021,
            'year_to' => 2022,
        ]);

        $this->assertEquals(2, $result['summary']['with_date']);
    }

    // ========================================================================
    // NEW STATISTICS TESTS
    // ========================================================================

    public function test_age_groups_distribution(): void
    {
        $now = now();
        // Age 25-34
        Staff::factory()->count(3)->create(['dob' => $now->subYears(30)]);
        // Age 35-44
        Staff::factory()->count(2)->create(['dob' => $now->subYears(40)]);
        // Age 45-54
        Staff::factory()->create(['dob' => $now->subYears(50)]);

        $result = $this->service->getAgeGroupsStats();

        $this->assertNotEmpty($result);
        $ageGroup25_34 = collect($result)->firstWhere('label', '25-34');
        $this->assertEquals(3, $ageGroup25_34['count']);
    }

    public function test_prison_distribution(): void
    {
        $prison = \App\Models\Prison::factory()->create(['prison_name' => 'Test Prison']);
        Staff::factory()->count(3)->create(['prison' => $prison->id, 'posting_category' => 'custodial_center']);
        Staff::factory()->count(2)->create(['prison' => null]);

        $result = $this->service->getPrisonStats();

        $prisonStat = collect($result)->firstWhere('label', 'Test Prison');
        $this->assertEquals(3, $prisonStat['count']);
    }

    public function test_lga_distribution_lists_the_top_lgas_and_adds_up_the_rest(): void
    {
        for ($i = 1; $i <= 32; $i++) {
            Staff::factory()->count($i === 1 ? 5 : 1)->create(['lga' => sprintf('LGA %02d', $i)]);
        }

        $result = $this->service->getLgaStats();

        $this->assertCount(31, $result);
        $this->assertSame('Lga 01', $result[0]['label']);
        $this->assertSame(5, $result[0]['count']);
        $this->assertSame('Other LGAs', $result[30]['label']);
        $this->assertSame(2, $result[30]['count']);
        $this->assertSame(36, array_sum(array_column($result, 'count')));
    }

    public function test_lga_distribution(): void
    {
        Staff::factory()->count(3)->create(['lga' => 'OBANILKU']);
        Staff::factory()->count(2)->create(['lga' => 'ATIBA']);
        Staff::factory()->create(['lga' => null]);

        $result = $this->service->getLgaStats();

        $lgaStat = collect($result)->firstWhere('label', 'Obanilku');
        $this->assertEquals(3, $lgaStat['count']);
    }

    public function test_document_verification_distribution(): void
    {
        \App\Models\StaffDocument::factory()->count(3)->create(['verification_status' => 'pending']);
        \App\Models\StaffDocument::factory()->count(2)->create(['verification_status' => 'verified']);
        \App\Models\StaffDocument::factory()->create(['verification_status' => 'rejected']);

        $result = $this->service->getDocumentVerificationStats();

        $pendingStat = collect($result)->firstWhere('label', 'Pending');
        $this->assertEquals(3, $pendingStat['count']);
    }

    public function test_document_expiry_distribution(): void
    {
        // Expired
        \App\Models\StaffDocument::factory()->count(2)->create(['expires_at' => now()->subDays(30)]);
        // Expiring soon (within 30 days)
        \App\Models\StaffDocument::factory()->count(2)->create(['expires_at' => now()->addDays(15)]);
        // Valid (more than 30 days)
        \App\Models\StaffDocument::factory()->count(3)->create(['expires_at' => now()->addDays(90)]);
        // No expiry date
        \App\Models\StaffDocument::factory()->create(['expires_at' => null]);

        $result = $this->service->getDocumentExpiryStats();

        $expiredStat = collect($result)->firstWhere('label', 'Expired');
        $this->assertEquals(2, $expiredStat['count']);
    }

    public function test_retirement_eligibility_distribution(): void
    {
        $now = now();
        // Eligible (57+ years)
        Staff::factory()->count(2)->create(['dob' => $now->subYears(58)]);
        // Due in 1 year (59+ years)
        Staff::factory()->count(1)->create(['dob' => $now->subYears(59)]);
        // Not yet eligible (under 57)
        Staff::factory()->count(3)->create(['dob' => $now->subYears(45)]);

        $result = $this->service->getRetirementEligibilityStats();

        $eligibleStat = collect($result)->firstWhere('label', 'Eligible (57-58 years)');
        $this->assertGreaterThan(0, $eligibleStat['count']);
        $this->assertEquals(6, collect($result)->sum('count'));
    }

    public function test_promotion_eligibility_distribution(): void
    {
        $now = now();
        // Eligible (3+ years in rank)
        Staff::factory()->count(2)->create(['present_appointment_date' => $now->copy()->subYears(4)]);
        // Due soon (2-3 years)
        Staff::factory()->count(2)->create(['present_appointment_date' => $now->copy()->subYears(2)]);
        // Not yet eligible (less than 2 years)
        Staff::factory()->count(2)->create(['present_appointment_date' => $now->copy()->subMonths(6)]);

        $result = $this->service->getPromotionEligibilityStats();

        $eligibleStat = collect($result)->firstWhere('label', 'Eligible (3+ years)');
        $this->assertGreaterThanOrEqual(2, $eligibleStat['count']);
    }

    public function test_zone_distribution(): void
    {
        $zone = \App\Models\Zone::factory()->create(['zone' => 'A']);
        Staff::factory()->count(3)->create(['zone_id' => $zone->id]);

        $result = $this->service->getZoneStats();

        $zoneStat = collect($result)->firstWhere('label', 'Zone A');
        $this->assertGreaterThan(0, $zoneStat['count']);
    }

    public function test_initial_rank_distribution(): void
    {
        $ranking = \App\Models\Ranking::factory()->create(['title' => 'IC I']);
        Staff::factory()->count(3)->create(['initial_rank' => $ranking->id]);

        $result = $this->service->getInitialRankStats();

        $this->assertNotEmpty($result);
        $total = collect($result)->sum('count');
        $this->assertEquals(3, $total);
    }

    public function test_posting_state_distribution(): void
    {
        $state = \App\Models\State::factory()->create(['state' => 'Abuja']);
        Staff::factory()->count(3)->create(['posting_category' => 'state', 'posting_state_id' => $state->id]);

        $result = $this->service->getPostingStateStats();

        $stateStat = collect($result)->firstWhere('label', 'Abuja');
        $this->assertEquals(3, $stateStat['count']);
    }

    public function test_legacy_assigned_state_filter_maps_to_posting_state(): void
    {
        $state = \App\Models\State::factory()->create(['state' => 'Kogi']);
        Staff::factory()->count(2)->create(['posting_state_id' => $state->id, 'sex' => 'Male']);
        Staff::factory()->create(['posting_state_id' => null, 'sex' => 'Male']);

        $result = $this->service->getGenderStats(['assigned_state' => $state->id]);

        $this->assertEquals(2, collect($result)->sum('count'));
    }

    public function test_level_distribution(): void
    {
        Staff::factory()->count(3)->create(['level' => 7]);
        Staff::factory()->count(2)->create(['level' => 10]);

        $result = $this->service->getLevelStats();

        $this->assertNotEmpty($result);
        $total = collect($result)->sum('count');
        $this->assertEquals(5, $total);
    }

    public function test_department_distribution(): void
    {
        Staff::factory()->count(3)->create(['department' => 'Operations']);
        Staff::factory()->count(2)->create(['department' => 'Admin']);

        $result = $this->service->getDepartmentStats();

        $deptStat = collect($result)->firstWhere('label', 'Operations');
        $this->assertEquals(3, $deptStat['count']);
    }

    public function test_staff_status_distribution_uses_the_statuses_lookup(): void
    {
        $status = Status::query()->forceCreate(['name' => 'Suspension', 'status' => 1]);
        Staff::factory()->count(3)->create(['staff_status_id' => $status->id]);
        Staff::factory()->count(2)->create(['staff_status_id' => null]);

        $result = collect($this->service->getStaffStatusStats());

        $this->assertEquals(3, $result->firstWhere('label', 'Suspension')['count']);
        $this->assertEquals(2, $result->firstWhere('label', 'No Status Set')['count']);
    }

    public function test_rank_distribution_shows_rank_titles_not_ids(): void
    {
        $ranking = Ranking::factory()->create(['title' => 'ASC II']);
        Staff::factory()->count(2)->create(['present_rank' => $ranking->id, 'initial_rank' => $ranking->id]);

        $this->assertSame('ASC II', $this->service->getRankStats()[0]['label']);
        $this->assertSame('ASC II', $this->service->getInitialRankStats()[0]['label']);
    }

    public function test_under_18_age_filter_is_applied(): void
    {
        Staff::factory()->create(['dob' => now()->subYears(16)->toDateString()]);
        Staff::factory()->count(2)->create(['dob' => now()->subYears(30)->toDateString()]);

        $result = $this->service->getAll(['age_range' => 'under-18']);

        $this->assertEquals(1, $result['overview']['total_staff']);
    }

    public function test_age_groups_are_a_list_in_age_order(): void
    {
        Staff::factory()->create(['dob' => now()->subYears(16)->toDateString()]);
        Staff::factory()->create(['dob' => now()->subYears(62)->toDateString()]);
        Staff::factory()->create(['dob' => now()->subYears(30)->toDateString()]);

        $result = $this->service->getAgeGroupsStats();

        $this->assertTrue(array_is_list($result));
        $this->assertSame(['Under 18', '25-34', '60+'], array_column($result, 'label'));
    }

    public function test_retirement_buckets_add_up_to_the_staff_total(): void
    {
        Staff::factory()->create(['dob' => now()->subYears(58)->toDateString()]);
        Staff::factory()->create(['dob' => now()->subYears(60)->toDateString()]);
        Staff::factory()->create(['dob' => now()->subYears(40)->toDateString()]);
        Staff::factory()->create(['dob' => null]);

        $result = collect($this->service->getRetirementEligibilityStats());

        $this->assertEquals(4, $result->sum('count'));
        $this->assertEquals(1, $result->firstWhere('label', 'Eligible (57-58 years)')['count']);
        $this->assertEquals(1, $result->firstWhere('label', 'Due in 1 Year (59+ years)')['count']);
        $this->assertEquals(1, $result->firstWhere('label', 'No Date of Birth')['count']);
    }

    public function test_education_and_document_stats_respect_staff_filters(): void
    {
        $lagos = Staff::factory()->create(['state_of_origin' => 'Lagos']);
        $kano = Staff::factory()->create(['state_of_origin' => 'Kano']);
        StaffEducation::factory()->count(2)->create(['service_no' => $lagos->service_no]);
        StaffEducation::factory()->count(3)->create(['service_no' => $kano->service_no]);
        StaffDocument::factory()->create(['service_no' => $lagos->service_no]);
        StaffDocument::factory()->count(4)->create(['service_no' => $kano->service_no]);

        $filters = ['state_of_origin' => 'Lagos'];

        $this->assertEquals(2, $this->service->getAll($filters)['overview']['education_records']);
        $this->assertEquals(1, collect($this->service->getDocumentVerificationStats($filters))->sum('count'));
    }

    public function test_marital_status_filter_narrows_staff_totals(): void
    {
        $married = Staff::factory()->create();
        $single = Staff::factory()->create();
        StaffDetail::factory()->create(['service_no' => $married->service_no, 'marital_status' => 'Married']);
        StaffDetail::factory()->create(['service_no' => $single->service_no, 'marital_status' => 'Single']);

        $result = $this->service->getAll(['marital_status' => 'Married']);

        $this->assertEquals(1, $result['overview']['total_staff']);
    }

    public function test_sections_return_only_their_tab(): void
    {
        Staff::factory()->count(2)->create();

        $overview = $this->service->getSection('overview');
        $this->assertArrayHasKey('appointment_summary', $overview);
        $this->assertArrayNotHasKey('lga', $overview);

        $this->assertSame(['present_rank', 'initial_rank'], array_keys($this->service->getSection('ranks')));
        $this->assertSame(['document_verification', 'document_expiry'], array_keys($this->service->getSection('documents')));

        $this->expectException(\InvalidArgumentException::class);
        $this->service->getSection('unknown');
    }

    public function test_saving_staff_refreshes_cached_statistics(): void
    {
        Staff::factory()->count(2)->create();
        $this->assertEquals(2, $this->service->getAll()['overview']['total_staff']);

        Staff::factory()->create();

        $this->assertEquals(3, $this->service->getAll()['overview']['total_staff']);
    }

    public function test_get_all_includes_new_statistics(): void
    {
        Staff::factory()->count(5)->create();

        $result = $this->service->getAll();

        $this->assertArrayHasKey('age_groups', $result);
        $this->assertArrayHasKey('prison', $result);
        $this->assertArrayHasKey('lga', $result);
        $this->assertArrayHasKey('retirement_eligibility', $result);
        $this->assertArrayHasKey('promotion_eligibility', $result);
    }

    public function test_age_groups_filters_by_state_of_origin(): void
    {
        $now = now();
        Staff::factory()->create(['dob' => $now->subYears(30), 'state_of_origin' => 'Lagos']);
        Staff::factory()->create(['dob' => $now->subYears(35), 'state_of_origin' => 'Kano']);

        $result = $this->service->getAgeGroupsStats(['state_of_origin' => 'Lagos']);

        $this->assertEquals(1, collect($result)->sum('count'));
    }

    public function test_prison_stats_filters_by_department(): void
    {
        $prison = \App\Models\Prison::factory()->create(['prison_name' => 'Test Prison']);
        Staff::factory()->create(['prison' => $prison->id, 'department' => 'Operations', 'posting_category' => 'custodial_center']);
        Staff::factory()->create(['prison' => $prison->id, 'department' => 'Admin', 'posting_category' => 'custodial_center']);

        $result = $this->service->getPrisonStats(['department' => 'Operations']);

        $prisonStat = collect($result)->firstWhere('label', 'Test Prison');
        $this->assertEquals(1, $prisonStat['count']);
    }

    public function test_retirement_eligibility_filters_by_sex(): void
    {
        $now = now();
        Staff::factory()->create(['dob' => $now->subYears(58), 'sex' => 'Male']);
        Staff::factory()->create(['dob' => $now->subYears(59), 'sex' => 'Female']);

        $result = $this->service->getRetirementEligibilityStats(['sex' => 'Male']);

        $this->assertEquals(1, collect($result)->sum('count'));
    }

    public function test_promotion_eligibility_filters_by_level(): void
    {
        $now = now();
        Staff::factory()->create(['present_appointment_date' => $now->subYears(4), 'level' => 7]);
        Staff::factory()->create(['present_appointment_date' => $now->subYears(5), 'level' => 10]);

        $result = $this->service->getPromotionEligibilityStats(['level' => 7]);

        $this->assertEquals(1, collect($result)->sum('count'));
    }
}
