<?php

namespace App\Services;

use App\Models\ChangeRequest;
use App\Models\Directorate;
use App\Models\Prison;
use App\Models\Staff;
use App\Models\State;
use App\Models\TrainingInstitute;
use App\Models\User;
use App\Models\WorkDistribution;
use App\Models\Zone;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

class DashboardService
{
    /**
     * Cache key for the organisation-wide figures (staff, lookups, distributions).
     */
    public const FIGURES_CACHE_KEY = 'dashboard:figures';

    /**
     * How long the organisation-wide figures are cached, in seconds.
     */
    public const FIGURES_CACHE_SECONDS = 300;

    /**
     * Dashboard figures for one admin: only the sections their permissions allow.
     *
     * Organisation-wide figures come from a short cache shared by everyone; sections are
     * removed per user after reading it, so the cache never carries one user's access to another.
     * Change request counts are never cached and are limited to what the user may see.
     *
     * @return array<string, mixed>
     */
    public function getStatsFor(Authenticatable $user): array
    {
        $figures = Cache::remember(self::FIGURES_CACHE_KEY, self::FIGURES_CACHE_SECONDS, fn () => $this->organisationFigures());

        $canViewStaff = $user->can('staff.view');
        $stats = [
            'zones' => $figures['zones'],
            'states' => $figures['states'],
            'prisons' => $figures['prisons'],
            'work_distributions' => $figures['work_distributions'],
            'directorates' => $figures['directorates'],
            'training_schools' => $figures['training_schools'],
        ];

        if ($canViewStaff) {
            $stats['staff'] = $figures['staff'];
            $stats['staff_distributions'] = $figures['staff_distributions'];
        }

        if ($user->can('user.view')) {
            $stats['users'] = $figures['users'];
        }

        if ($user->can('change_request.view') || $user->can('change_request.view_all')) {
            $stats['change_requests'] = $this->changeRequestCounts($user);
        }

        return $stats;
    }

    /**
     * Change request counts by status, limited to the requests this user can see (same as the Approvals list).
     *
     * @return array{total: int, pending: int, approved: int, rejected: int}
     */
    public function changeRequestCounts(Authenticatable $user): array
    {
        $counts = ChangeRequest::visibleTo($user)
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        return [
            'total' => (int) $counts->sum(),
            'pending' => (int) ($counts['PENDING'] ?? 0),
            'approved' => (int) ($counts['APPROVED'] ?? 0),
            'rejected' => (int) ($counts['REJECTED'] ?? 0),
        ];
    }

    /**
     * Forget the cached organisation-wide figures (e.g. after bulk imports).
     */
    public function forgetCachedFigures(): void
    {
        Cache::forget(self::FIGURES_CACHE_KEY);
    }

    /**
     * @return array<string, mixed>
     */
    protected function organisationFigures(): array
    {
        $staffTotals = Staff::query()
            ->toBase()
            ->selectRaw('COUNT(*) as total, COALESCE(SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), 0) as active')
            ->first();

        return [
            'staff' => [
                'total' => (int) ($staffTotals->total ?? 0),
                'active' => (int) ($staffTotals->active ?? 0),
            ],
            'users' => [
                'total' => User::query()->count(),
            ],
            'zones' => Zone::query()->count(),
            'states' => State::query()
                ->whereRaw('LOWER(`state`) NOT LIKE ?', ['%national%'])
                ->whereRaw('LOWER(`state`) NOT LIKE ?', ['%hq%'])
                ->whereRaw('LOWER(`state`) NOT LIKE ?', ['%headquarters%'])
                ->count(),
            'prisons' => Prison::query()->count(),
            'work_distributions' => WorkDistribution::query()->count(),
            'directorates' => Directorate::query()->count(),
            'training_schools' => TrainingInstitute::query()->count(),
            'staff_distributions' => [
                'work_distributions' => $this->staffDistribution('work_distribution_id', WorkDistribution::class, 'name'),
                'directorates' => $this->staffDistribution('directorate_id', Directorate::class, 'name'),
                'training_schools' => $this->staffDistribution('training_institute_id', TrainingInstitute::class, 'name'),
            ],
        ];
    }

    /**
     * Staff counts per lookup label. Grouping by the indexed foreign key and naming the groups
     * afterwards avoids a join and a GROUP BY on an expression over the whole staff table.
     * A missing key, or one pointing at a deleted lookup row, counts as "Unassigned";
     * lookup rows sharing a name are merged under that name.
     *
     * @param  class-string<Model>  $lookupModel
     * @return array<string, int>
     */
    protected function staffDistribution(string $foreignKey, string $lookupModel, string $nameColumn): array
    {
        $countsById = Staff::query()
            ->toBase()
            ->selectRaw("{$foreignKey} as lookup_id, COUNT(*) as aggregate")
            ->groupBy($foreignKey)
            ->pluck('aggregate', 'lookup_id');

        $ids = $countsById->keys()->filter(fn ($id) => $id !== null && $id !== '')->values()->all();
        $names = $ids === [] ? collect() : $lookupModel::query()->whereKey($ids)->pluck($nameColumn, 'id');

        $distribution = [];
        foreach ($countsById as $id => $count) {
            $name = ($id === null || $id === '') ? null : $names->get($id);
            $label = ($name === null || $name === '') ? 'Unassigned' : (string) $name;
            $distribution[$label] = ($distribution[$label] ?? 0) + (int) $count;
        }

        ksort($distribution, SORT_STRING | SORT_FLAG_CASE);

        return $distribution;
    }
}
