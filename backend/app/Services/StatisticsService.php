<?php

namespace App\Services;

use App\Helpers\FilterHelper;
use App\Models\Prison;
use App\Models\Staff;
use App\Models\StaffDetail;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use App\Models\State;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use InvalidArgumentException;

/**
 * Workforce statistics. Every distribution item has the shape
 * array{label: string, count: int, percentage: float|int}.
 *
 * Results are cached briefly per (statistic, filters); any staff save bumps the
 * cache version so edits show up on the next request.
 */
class StatisticsService
{
    private const CACHE_TTL = 120;

    private const CACHE_VERSION_KEY = 'statistics.version';

    /** The page's tabs; each one loads as a single request. */
    public const SECTIONS = ['overview', 'demographics', 'locations', 'ranks', 'eligibility', 'documents'];

    /** Filters that narrow the set of staff (document-only filters excluded). */
    public const STAFF_FILTER_KEYS = [
        'state_of_origin', 'posting_category', 'posting_state_id', 'assigned_state', 'sex',
        'present_rank', 'initial_rank', 'level', 'department', 'status', 'directorate_id',
        'staff_status_id', 'work_distribution_id', 'training_institute_id', 'prison', 'lga',
        'zone_id', 'zone', 'age_range', 'year_from', 'year_to', 'marital_status',
    ];

    /** Columns matched by plain equality on the staff table. */
    private const EXACT_STAFF_COLUMNS = [
        'posting_state_id', 'sex', 'present_rank', 'initial_rank', 'level', 'department',
        'directorate_id', 'status', 'staff_status_id', 'work_distribution_id',
        'training_institute_id', 'prison', 'lga', 'zone_id',
    ];

    /** Age bucket label => the age it stays below; anyone older falls into 60+. */
    private const AGE_BUCKETS = [
        'Under 18' => 18,
        '18-24' => 25,
        '25-34' => 35,
        '35-44' => 45,
        '45-54' => 55,
        '55-59' => 60,
    ];

    private const POSTING_CATEGORY_LABELS = [
        'headquarters' => 'National Headquarters',
        'zone' => 'Zonal Command',
        'state' => 'State Command',
        'custodial_center' => 'Custodial Center',
        'special_institute' => 'Special Institute',
    ];

    private const MONTHS = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    /**
     * Every staff statistic in one payload (documents excluded).
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function getAll(array $filters = []): array
    {
        return $this->remember('all', $filters, function (array $filters): array {
            $all = $this->buildSection('overview', $filters);
            $total = $all['overview']['total_staff'];
            foreach (['demographics', 'locations', 'ranks', 'eligibility'] as $section) {
                $all += $this->buildSection($section, $filters, $total);
            }

            return $all;
        });
    }

    /**
     * The statistics one tab of the page shows.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function getSection(string $section, array $filters = []): array
    {
        if (! in_array($section, self::SECTIONS, true)) {
            throw new InvalidArgumentException("Unknown statistics section [{$section}].");
        }

        return $this->remember("section.{$section}", $filters, fn (array $filters): array => $this->buildSection($section, $filters));
    }

    public function getGenderStats(array $filters = []): array
    {
        return $this->staffStat('gender', $filters, 'genderDistribution');
    }

    public function getMaritalStatusStats(array $filters = []): array
    {
        return $this->remember('marital-status', $filters, fn (array $filters): array => $this->maritalStatusDistribution($filters));
    }

    public function getStateOfOriginStats(array $filters = []): array
    {
        return $this->staffStat('state-of-origin', $filters, 'stateOfOriginDistribution');
    }

    public function getPostingStateStats(array $filters = []): array
    {
        return $this->staffStat('posting-state', $filters, 'postingStateDistribution');
    }

    public function getPostingCategoryStats(array $filters = []): array
    {
        return $this->staffStat('posting-category', $filters, 'postingCategoryDistribution');
    }

    public function getZoneStats(array $filters = []): array
    {
        return $this->staffStat('zone', $filters, 'zoneDistribution');
    }

    public function getLevelStats(array $filters = []): array
    {
        return $this->staffStat('level', $filters, 'levelDistribution');
    }

    public function getDepartmentStats(array $filters = []): array
    {
        return $this->staffStat('department', $filters, 'departmentDistribution');
    }

    public function getStaffStatusStats(array $filters = []): array
    {
        return $this->staffStat('staff-status', $filters, 'staffStatusDistribution');
    }

    public function getRankStats(array $filters = []): array
    {
        return $this->staffStat('rank', $filters, 'presentRankDistribution');
    }

    public function getInitialRankStats(array $filters = []): array
    {
        return $this->staffStat('initial-rank', $filters, 'initialRankDistribution');
    }

    public function getAgeGroupsStats(array $filters = []): array
    {
        return $this->staffStat('age-groups', $filters, 'ageGroupsDistribution');
    }

    public function getPrisonStats(array $filters = []): array
    {
        return $this->staffStat('prison', $filters, 'prisonDistribution');
    }

    public function getLgaStats(array $filters = []): array
    {
        return $this->staffStat('lga', $filters, 'lgaDistribution');
    }

    public function getRetirementEligibilityStats(array $filters = []): array
    {
        return $this->staffStat('retirement-eligibility', $filters, 'retirementEligibilityDistribution');
    }

    public function getPromotionEligibilityStats(array $filters = []): array
    {
        return $this->staffStat('promotion-eligibility', $filters, 'promotionEligibilityDistribution');
    }

    public function getEducationTypeStats(array $filters = []): array
    {
        return $this->remember('education-type', $filters, fn (array $filters): array => $this->educationTypeDistribution($filters));
    }

    public function getDocumentVerificationStats(array $filters = []): array
    {
        return $this->remember('documents-verification', $filters, function (array $filters): array {
            $documents = $this->documentsQuery($filters);

            return $this->documentVerificationDistribution($documents, (clone $documents)->count());
        });
    }

    public function getDocumentExpiryStats(array $filters = []): array
    {
        return $this->remember('documents-expiry', $filters, function (array $filters): array {
            $documents = $this->documentsQuery($filters);

            return $this->documentExpiryDistribution($documents, (clone $documents)->count());
        });
    }

    /**
     * @return array{by_year: array, by_month: array, by_state_origin_year: array, summary: array}
     */
    public function getAppointmentTrends(array $filters = []): array
    {
        return $this->remember('appointment-trends', $filters, function (array $filters): array {
            $staff = $this->staffQuery($filters);
            ['total' => $total, 'summary' => $summary] = $this->staffTotals($staff);
            $appointments = $this->appointmentsByYearAndMonth($staff, $total);

            return [
                'by_year' => $appointments['by_year'],
                'by_month' => $appointments['by_month'],
                'by_state_origin_year' => $this->appointmentByStateOriginYear($staff),
                'summary' => $summary,
            ];
        });
    }

    /**
     * Drop every cached statistic (bumps the version that is part of each key).
     */
    public static function flushCache(): void
    {
        Cache::forever(self::CACHE_VERSION_KEY, (string) hrtime(true));
    }

    // ========================================================================
    // SECTIONS
    // ========================================================================

    /**
     * @param  array<string, mixed>  $filters  Already normalised.
     * @param  int|null  $total  The filtered staff count, when already known.
     * @return array<string, mixed>
     */
    private function buildSection(string $section, array $filters, ?int $total = null): array
    {
        if ($section === 'documents') {
            $documents = $this->documentsQuery($filters);
            $documentTotal = (clone $documents)->count();

            return [
                'document_verification' => $this->documentVerificationDistribution($documents, $documentTotal),
                'document_expiry' => $this->documentExpiryDistribution($documents, $documentTotal),
            ];
        }

        $staff = $this->staffQuery($filters);

        if ($section === 'overview') {
            return $this->overviewSection($staff, $filters);
        }

        $total ??= (clone $staff)->count();

        return match ($section) {
            'demographics' => [
                'age_groups' => $this->ageGroupsDistribution($staff, $total),
                'education_type' => $this->educationTypeDistribution($filters),
                'level' => $this->levelDistribution($staff, $total),
            ],
            'locations' => [
                'state_of_origin' => $this->stateOfOriginDistribution($staff, $total),
                'posting_category' => $this->postingCategoryDistribution($staff, $total),
                'posting_state' => $this->postingStateDistribution($staff, $total),
                'zone' => $this->zoneDistribution($staff, $total),
                'prison' => $this->prisonDistribution($staff, $total),
                'lga' => $this->lgaDistribution($staff, $total),
            ],
            'ranks' => [
                'present_rank' => $this->presentRankDistribution($staff, $total),
                'initial_rank' => $this->initialRankDistribution($staff, $total),
            ],
            'eligibility' => [
                'retirement_eligibility' => $this->retirementEligibilityDistribution($staff, $total),
                'promotion_eligibility' => $this->promotionEligibilityDistribution($staff, $total),
            ],
        };
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    private function overviewSection(Builder $staff, array $filters): array
    {
        ['total' => $total, 'summary' => $summary] = $this->staffTotals($staff);
        $detailsTotal = $this->detailsQuery($filters)->count();
        $appointments = $this->appointmentsByYearAndMonth($staff, $total);

        return [
            'overview' => [
                'total_staff' => $total,
                'staff_with_details' => $detailsTotal,
                'education_records' => $this->educationQuery($filters)->count(),
                'filters_applied' => $this->hasStaffFilters($filters),
            ],
            'gender' => $this->genderDistribution($staff, $total),
            'marital_status' => $this->maritalStatusDistribution($filters, $detailsTotal),
            'department' => $this->departmentDistribution($staff, $total),
            'staff_status' => $this->staffStatusDistribution($staff, $total),
            'appointment_by_year' => $appointments['by_year'],
            'appointment_by_month' => $appointments['by_month'],
            'appointment_summary' => $summary,
        ];
    }

    // ========================================================================
    // CACHING AND FILTERS
    // ========================================================================

    /**
     * @param  array<string, mixed>  $filters
     * @param  callable(array<string, mixed>): array  $build
     */
    private function remember(string $name, array $filters, callable $build): array
    {
        $filters = $this->normalizeFilters($filters);
        ksort($filters);

        $key = sprintf(
            'statistics.%s.%s.%s',
            Cache::get(self::CACHE_VERSION_KEY, '1'),
            $name,
            md5((string) json_encode($filters)),
        );

        return Cache::remember($key, self::CACHE_TTL, fn (): array => $build($filters));
    }

    /**
     * A cached staff distribution: the filtered staff query and its total, passed to $method.
     *
     * @param  array<string, mixed>  $filters
     */
    private function staffStat(string $name, array $filters, string $method): array
    {
        return $this->remember($name, $filters, function (array $filters) use ($method): array {
            $staff = $this->staffQuery($filters);

            return $this->{$method}($staff, (clone $staff)->count());
        });
    }

    /**
     * Drop empty values, map legacy keys and resolve name lookups to ids once.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    private function normalizeFilters(array $filters): array
    {
        $filters = array_filter($filters, fn ($value): bool => $value !== null && $value !== '');

        if (isset($filters['assigned_state']) && ! isset($filters['posting_state_id'])) {
            $filters['posting_state_id'] = $filters['assigned_state'];
        }
        unset($filters['assigned_state']);

        if (isset($filters['posting_state_id'])) {
            $filters['posting_state_id'] = is_numeric($filters['posting_state_id'])
                ? (int) $filters['posting_state_id']
                : (int) State::query()->where('state', (string) $filters['posting_state_id'])->value('id');
        }

        if (isset($filters['prison'])) {
            $filters['prison'] = is_numeric($filters['prison'])
                ? (int) $filters['prison']
                : (int) Prison::query()->where('prison_name', (string) $filters['prison'])->value('id');
        }

        return $filters;
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function hasStaffFilters(array $filters): bool
    {
        return array_intersect_key($filters, array_flip(self::STAFF_FILTER_KEYS)) !== [];
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function staffQuery(array $filters): Builder
    {
        $query = Staff::query();
        $this->applyStaffFilters($query, $filters);

        return $query;
    }

    /**
     * The one place staff filters are applied; also used inside whereHas('staff')
     * so details, education and document statistics honour the same filters.
     *
     * @param  array<string, mixed>  $filters  Already normalised.
     */
    private function applyStaffFilters(Builder $query, array $filters): void
    {
        if (isset($filters['state_of_origin'])) {
            $state = trim((string) $filters['state_of_origin']);
            if (strtoupper(str_replace('.', '', $state)) === 'FCT') {
                $query->whereIn('staff.state_of_origin', ['FCT', 'F.C.T.', 'F.C.T']);
            } else {
                $query->where('staff.state_of_origin', $state);
            }
        }

        if (isset($filters['posting_category'])) {
            $filters['posting_category'] === 'none'
                ? $query->whereNull('staff.posting_category')
                : $query->where('staff.posting_category', $filters['posting_category']);
        }

        foreach (self::EXACT_STAFF_COLUMNS as $column) {
            if (isset($filters[$column])) {
                $query->where("staff.{$column}", $filters[$column]);
            }
        }

        if (isset($filters['zone'])) {
            $query->whereHas('zone', fn (Builder $zone) => $zone->where('zone', $filters['zone']));
        }

        if (isset($filters['age_range'])) {
            FilterHelper::applyAgeRangeFilter($query, $filters['age_range']);
        }

        if (isset($filters['year_from'])) {
            $query->where('staff.date_of_first_appointment', '>=', ((int) $filters['year_from']).'-01-01');
        }

        if (isset($filters['year_to'])) {
            $query->where('staff.date_of_first_appointment', '<', ((int) $filters['year_to'] + 1).'-01-01');
        }

        if (isset($filters['marital_status'])) {
            $query->whereHas('details', fn (Builder $details) => $details->where('marital_status', $filters['marital_status']));
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function detailsQuery(array $filters): Builder
    {
        $query = StaffDetail::query();

        if (isset($filters['marital_status'])) {
            $query->where('marital_status', $filters['marital_status']);
        }

        $staffFilters = Arr::except($filters, ['marital_status']);
        if ($this->hasStaffFilters($staffFilters)) {
            $query->whereHas('staff', fn (Builder $staff) => $this->applyStaffFilters($staff, $staffFilters));
        }

        return $query;
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function educationQuery(array $filters): Builder
    {
        $query = StaffEducation::query();

        if ($this->hasStaffFilters($filters)) {
            $query->whereHas('staff', fn (Builder $staff) => $this->applyStaffFilters($staff, $filters));
        }

        return $query;
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function documentsQuery(array $filters): Builder
    {
        $query = StaffDocument::query();

        if (isset($filters['verification_status'])) {
            $query->where('verification_status', $filters['verification_status']);
        }

        if (isset($filters['document_type'])) {
            $query->where('document_type', $filters['document_type']);
        }

        if ($this->hasStaffFilters($filters)) {
            $query->whereHas('staff', fn (Builder $staff) => $this->applyStaffFilters($staff, $filters));
        }

        return $query;
    }

    // ========================================================================
    // DISTRIBUTIONS
    // ========================================================================

    /**
     * @return array{label: string, count: int, percentage: float|int}
     */
    private function item(string $label, int $count, int $total): array
    {
        return [
            'label' => $label,
            'count' => $count,
            'percentage' => $total > 0 ? round(($count / $total) * 100, 2) : 0,
        ];
    }

    /**
     * Run a "label, COUNT(*) as count" query and shape its rows.
     *
     * @param  callable(mixed): string|null  $formatLabel
     */
    private function grouped(Builder $query, int $total, string $fallbackLabel = 'Not Specified', ?callable $formatLabel = null): array
    {
        return $query->toBase()->get()
            ->map(function (object $row) use ($total, $fallbackLabel, $formatLabel): array {
                $label = $row->label === null || $row->label === ''
                    ? $fallbackLabel
                    : ($formatLabel ? $formatLabel($row->label) : (string) $row->label);

                return $this->item($label, (int) $row->count, $total);
            })
            ->values()
            ->all();
    }

    private function genderDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)->selectRaw('staff.sex as label, COUNT(*) as count')->groupBy('staff.sex')->orderByDesc('count'),
            $total,
        );
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function maritalStatusDistribution(array $filters, ?int $total = null): array
    {
        $details = $this->detailsQuery($filters);
        $total ??= (clone $details)->count();

        return $this->grouped(
            $details->selectRaw('marital_status as label, COUNT(*) as count')->groupBy('marital_status')->orderByDesc('count'),
            $total,
        );
    }

    private function stateOfOriginDistribution(Builder $staff, int $total): array
    {
        return (clone $staff)
            ->toBase()
            ->selectRaw('staff.state_of_origin as label, COUNT(*) as count')
            ->groupBy('staff.state_of_origin')
            ->get()
            ->groupBy(fn (object $row): string => $this->normalizeStateLabel($row->label))
            ->map(fn ($rows, string $label): array => $this->item($label, (int) $rows->sum('count'), $total))
            ->sortByDesc('count')
            ->values()
            ->all();
    }

    /**
     * Title case, with F.C.T. and FCT treated as the same state.
     */
    private function normalizeStateLabel(?string $label): string
    {
        if ($label === null || trim($label) === '') {
            return 'Not Specified';
        }

        $normalized = strtoupper(trim($label));
        if (str_replace('.', '', $normalized) === 'FCT') {
            return 'F.C.T.';
        }

        return ucwords(strtolower($normalized));
    }

    private function postingCategoryDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)->selectRaw('staff.posting_category as label, COUNT(*) as count')->groupBy('staff.posting_category')->orderByDesc('count'),
            $total,
            'Not Posted',
            fn (string $category): string => self::POSTING_CATEGORY_LABELS[$category] ?? 'Not Posted',
        );
    }

    private function postingStateDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)
                ->join('states', 'staff.posting_state_id', '=', 'states.id')
                ->selectRaw('states.state as label, COUNT(*) as count')
                ->groupBy('states.state')
                ->orderByDesc('count'),
            $total,
            'Unassigned',
        );
    }

    private function zoneDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)
                ->join('zones', 'staff.zone_id', '=', 'zones.id')
                ->selectRaw('zones.zone as label, COUNT(*) as count')
                ->groupBy('zones.zone')
                ->orderBy('zones.zone'),
            $total,
            'Unassigned',
            fn (string $zone): string => 'Zone '.$zone,
        );
    }

    /**
     * Ranks are stored as ranking ids; older rows that hold a title show as-is.
     */
    private function rankDistribution(Builder $staff, int $total, string $column): array
    {
        return $this->grouped(
            (clone $staff)
                ->leftJoin('rankings as rank_lookup', 'rank_lookup.id', '=', "staff.{$column}")
                ->selectRaw("COALESCE(rank_lookup.title, staff.{$column}) as label, COUNT(*) as count")
                ->groupBy('label')
                ->orderByDesc('count'),
            $total,
        );
    }

    private function presentRankDistribution(Builder $staff, int $total): array
    {
        return $this->rankDistribution($staff, $total, 'present_rank');
    }

    private function initialRankDistribution(Builder $staff, int $total): array
    {
        return $this->rankDistribution($staff, $total, 'initial_rank');
    }

    private function levelDistribution(Builder $staff, int $total): array
    {
        $concat = $this->isSqlite() ? "'GL-' || staff.level" : "CONCAT('GL-', staff.level)";

        return $this->grouped(
            (clone $staff)
                ->leftJoin('levels', 'staff.level', '=', 'levels.level_number')
                ->selectRaw("COALESCE(levels.level, {$concat}) as label, COUNT(*) as count")
                ->groupBy('label', 'staff.level')
                ->orderBy('staff.level'),
            $total,
        );
    }

    private function departmentDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)->selectRaw('staff.department as label, COUNT(*) as count')->groupBy('staff.department')->orderByDesc('count'),
            $total,
        );
    }

    /**
     * Grouped by the statuses lookup (the same field the Statuses filter uses).
     */
    private function staffStatusDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)
                ->leftJoin('statuses', 'statuses.id', '=', 'staff.staff_status_id')
                ->selectRaw('statuses.name as label, COUNT(*) as count')
                ->groupBy('statuses.name')
                ->orderByDesc('count'),
            $total,
            'No Status Set',
        );
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function educationTypeDistribution(array $filters): array
    {
        $education = $this->educationQuery($filters);
        $total = (clone $education)->count();

        return $this->grouped(
            $education->selectRaw('type as label, COUNT(*) as count')->groupBy('type')->orderByDesc('count'),
            $total,
        );
    }

    /**
     * By-year and by-month appointment counts from one grouped query.
     *
     * @return array{by_year: list<array>, by_month: list<array>}
     */
    private function appointmentsByYearAndMonth(Builder $staff, int $total): array
    {
        $year = $this->yearExpression('staff.date_of_first_appointment');
        $month = $this->monthExpression('staff.date_of_first_appointment');

        $rows = (clone $staff)
            ->toBase()
            ->selectRaw("{$year} as year, {$month} as month, COUNT(*) as count")
            ->whereNotNull('staff.date_of_first_appointment')
            ->groupBy('year', 'month')
            ->get();

        $sumBy = fn (string $key) => $rows
            ->groupBy(fn (object $row): int => (int) $row->{$key})
            ->map(fn ($group): int => (int) $group->sum('count'))
            ->sortKeys();

        return [
            'by_year' => $sumBy('year')
                ->map(fn (int $count, int $year): array => $this->item((string) $year, $count, $total))
                ->values()
                ->all(),
            'by_month' => $sumBy('month')
                ->map(fn (int $count, int $month): array => $this->item(self::MONTHS[$month] ?? (string) $month, $count, $total))
                ->values()
                ->all(),
        ];
    }

    /**
     * The staff count and appointment-date summary in one query.
     *
     * @return array{total: int, summary: array{with_date: int, without_date: int, earliest: string|null, latest: string|null}}
     */
    private function staffTotals(Builder $staff): array
    {
        $row = (clone $staff)
            ->toBase()
            ->selectRaw('COUNT(*) as total, COUNT(staff.date_of_first_appointment) as with_date, MIN(staff.date_of_first_appointment) as earliest, MAX(staff.date_of_first_appointment) as latest')
            ->first();

        $total = (int) ($row->total ?? 0);
        $withDate = (int) ($row->with_date ?? 0);

        return [
            'total' => $total,
            'summary' => [
                'with_date' => $withDate,
                'without_date' => $total - $withDate,
                'earliest' => $row->earliest ?? null,
                'latest' => $row->latest ?? null,
            ],
        ];
    }

    private function appointmentByStateOriginYear(Builder $staff): array
    {
        $year = $this->yearExpression('staff.date_of_first_appointment');

        return (clone $staff)
            ->toBase()
            ->selectRaw("staff.state_of_origin as state_of_origin, {$year} as year, COUNT(*) as count")
            ->whereNotNull('staff.date_of_first_appointment')
            ->whereNotNull('staff.state_of_origin')
            ->groupBy('staff.state_of_origin', 'year')
            ->orderBy('staff.state_of_origin')
            ->orderBy('year')
            ->get()
            ->map(fn (object $row): array => [
                'state' => $this->normalizeStateLabel($row->state_of_origin),
                'year' => $row->year,
                'count' => (int) $row->count,
            ])
            ->all();
    }

    /**
     * Bucketed in SQL: one grouped query instead of loading every staff row.
     */
    private function ageGroupsDistribution(Builder $staff, int $total): array
    {
        $today = Carbon::today();
        $cases = [];
        $bindings = [];
        foreach (self::AGE_BUCKETS as $label => $belowAge) {
            $cases[] = 'WHEN staff.dob > ? THEN ?';
            $bindings[] = $today->copy()->subYears($belowAge)->toDateString();
            $bindings[] = $label;
        }
        $bindings[] = '60+';

        $counts = (clone $staff)
            ->toBase()
            ->selectRaw('CASE '.implode(' ', $cases).' ELSE ? END as bucket, COUNT(*) as count', $bindings)
            ->whereNotNull('staff.dob')
            ->groupBy('bucket')
            ->pluck('count', 'bucket');

        return collect([...array_keys(self::AGE_BUCKETS), '60+'])
            ->filter(fn (string $label): bool => (int) ($counts[$label] ?? 0) > 0)
            ->map(fn (string $label): array => $this->item($label, (int) $counts[$label], $total))
            ->values()
            ->all();
    }

    private function prisonDistribution(Builder $staff, int $total): array
    {
        return $this->grouped(
            (clone $staff)
                ->where('staff.posting_category', 'custodial_center')
                ->join('prisons', 'staff.prison', '=', 'prisons.id')
                ->selectRaw('prisons.prison_name as label, COUNT(*) as count')
                ->groupBy('prisons.prison_name')
                ->orderByDesc('count'),
            $total,
            'Unassigned',
        );
    }

    /** LGAs listed by name; the rest are added up in one "Other LGAs" row. */
    private const LGA_TOP_N = 30;

    private function lgaDistribution(Builder $staff, int $total): array
    {
        // The data holds hundreds of LGA spellings and the page charts the top 10, so the full
        // list made this the largest statistics response (~150 KB) for rows nobody sees.
        return $this->topWithOther($this->grouped(
            (clone $staff)
                ->selectRaw('staff.lga as label, COUNT(*) as count')
                ->whereNotNull('staff.lga')
                ->where('staff.lga', '!=', '')
                ->groupBy('staff.lga')
                ->orderByDesc('count'),
            $total,
            'Not Specified',
            fn (string $lga): string => ucwords(strtolower($lga)),
        ), self::LGA_TOP_N, 'Other LGAs', $total);
    }

    /**
     * Keep the first $limit rows (already sorted by count) and add up the rest in one row.
     *
     * @param  list<array{label: string, count: int, percentage: float|int}>  $rows
     * @return list<array{label: string, count: int, percentage: float|int}>
     */
    private function topWithOther(array $rows, int $limit, string $otherLabel, int $total): array
    {
        if (count($rows) <= $limit) {
            return $rows;
        }

        $rest = array_sum(array_column(array_slice($rows, $limit), 'count'));

        return [...array_slice($rows, 0, $limit), $this->item($otherLabel, $rest, $total)];
    }

    /**
     * Separate buckets that add up to the staff total, counted in one query.
     */
    private function retirementEligibilityDistribution(Builder $staff, int $total): array
    {
        $age57 = Carbon::today()->subYears(57)->toDateString();
        $age59 = Carbon::today()->subYears(59)->toDateString();

        $row = (clone $staff)
            ->toBase()
            ->selectRaw(
                'SUM(CASE WHEN staff.dob <= ? AND staff.dob > ? THEN 1 ELSE 0 END) as eligible,
                 SUM(CASE WHEN staff.dob <= ? THEN 1 ELSE 0 END) as due,
                 SUM(CASE WHEN staff.dob > ? THEN 1 ELSE 0 END) as not_yet,
                 SUM(CASE WHEN staff.dob IS NULL THEN 1 ELSE 0 END) as no_date',
                [$age57, $age59, $age59, $age57],
            )
            ->first();

        return $this->buckets([
            'Eligible (57-58 years)' => $row->eligible ?? 0,
            'Due in 1 Year (59+ years)' => $row->due ?? 0,
            'Not Yet Eligible (under 57)' => $row->not_yet ?? 0,
            'No Date of Birth' => $row->no_date ?? 0,
        ], $total, ['No Date of Birth']);
    }

    /**
     * Years in the current rank, as separate buckets counted in one query.
     */
    private function promotionEligibilityDistribution(Builder $staff, int $total): array
    {
        $threeYears = Carbon::today()->subYears(3)->toDateString();
        $twoYears = Carbon::today()->subYears(2)->toDateString();

        $row = (clone $staff)
            ->toBase()
            ->selectRaw(
                'SUM(CASE WHEN staff.present_appointment_date <= ? THEN 1 ELSE 0 END) as eligible,
                 SUM(CASE WHEN staff.present_appointment_date <= ? AND staff.present_appointment_date > ? THEN 1 ELSE 0 END) as due_soon,
                 SUM(CASE WHEN staff.present_appointment_date > ? THEN 1 ELSE 0 END) as not_yet,
                 SUM(CASE WHEN staff.present_appointment_date IS NULL THEN 1 ELSE 0 END) as no_date',
                [$threeYears, $twoYears, $threeYears, $twoYears],
            )
            ->first();

        return $this->buckets([
            'Eligible (3+ years)' => $row->eligible ?? 0,
            'Due Soon (2-3 years)' => $row->due_soon ?? 0,
            'Not Yet Eligible' => $row->not_yet ?? 0,
            'No Appointment Date' => $row->no_date ?? 0,
        ], $total, ['No Appointment Date']);
    }

    private function documentVerificationDistribution(Builder $documents, int $total): array
    {
        return $this->grouped(
            (clone $documents)->selectRaw('verification_status as label, COUNT(*) as count')->groupBy('verification_status')->orderByDesc('count'),
            $total,
            'Unknown',
            fn (string $status): string => ucfirst($status),
        );
    }

    private function documentExpiryDistribution(Builder $documents, int $total): array
    {
        $today = Carbon::today()->toDateString();
        $soon = Carbon::today()->addDays(31)->toDateString();

        $row = (clone $documents)
            ->toBase()
            ->selectRaw(
                'SUM(CASE WHEN expires_at < ? THEN 1 ELSE 0 END) as expired,
                 SUM(CASE WHEN expires_at >= ? AND expires_at < ? THEN 1 ELSE 0 END) as expiring,
                 SUM(CASE WHEN expires_at >= ? THEN 1 ELSE 0 END) as valid,
                 SUM(CASE WHEN expires_at IS NULL THEN 1 ELSE 0 END) as no_expiry',
                [$today, $today, $soon, $soon],
            )
            ->first();

        $counts = [
            'Expired' => $row->expired ?? 0,
            'Expiring Soon (30 days)' => $row->expiring ?? 0,
            'Valid' => $row->valid ?? 0,
            'No Expiry Date' => $row->no_expiry ?? 0,
        ];

        return $this->buckets($counts, $total, array_keys($counts));
    }

    /**
     * @param  array<string, int|string|null>  $counts
     * @param  list<string>  $hideWhenZero  Buckets left out when empty.
     */
    private function buckets(array $counts, int $total, array $hideWhenZero = []): array
    {
        return collect($counts)
            ->map(fn ($count): int => (int) $count)
            ->reject(fn (int $count, string $label): bool => $count === 0 && in_array($label, $hideWhenZero, true))
            ->map(fn (int $count, string $label): array => $this->item($label, $count, $total))
            ->values()
            ->all();
    }

    // ========================================================================
    // SQL HELPERS
    // ========================================================================

    private function isSqlite(): bool
    {
        return config('database.connections.'.config('database.default').'.driver') === 'sqlite';
    }

    private function yearExpression(string $column): string
    {
        return $this->isSqlite() ? "strftime('%Y', {$column})" : "YEAR({$column})";
    }

    private function monthExpression(string $column): string
    {
        return $this->isSqlite() ? "CAST(strftime('%m', {$column}) AS INTEGER)" : "MONTH({$column})";
    }
}
