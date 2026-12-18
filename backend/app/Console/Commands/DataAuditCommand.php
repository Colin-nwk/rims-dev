<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Read-only checks for the data questions the live test left open (D3–D6 in
 * docs/qa/2026-12-18-demo-live-test.md). Prints counts and code values only: no names, dates of
 * birth or other personal details, so the output can be pasted for review.
 *
 * Nothing is written to either database.
 */
class DataAuditCommand extends Command
{
    protected $signature = 'rims:data-audit
                            {--old=rims_old : Connection name of the old RIMS database}
                            {--samples=5 : Service numbers to list per check}';

    protected $description = 'Read-only counts comparing migrated staff with the old RIMS (empty records, postings, ages, status)';

    private ConnectionInterface $new;

    private ?ConnectionInterface $old = null;

    public function handle(): int
    {
        $this->new = DB::connection();
        try {
            $this->old = DB::connection((string) $this->option('old'));
            $this->old->getPdo();
        } catch (Throwable $e) {
            $this->old = null;
            $this->warn('Old database not reachable ('.$e->getMessage().'): only the new database is checked.');
        }

        $this->emptyRecords();
        $this->postings();
        $this->ages();
        $this->statusCounts();

        return self::SUCCESS;
    }

    /** D3: staff with none of the main fields, and whether the old rows have them. */
    private function emptyRecords(): void
    {
        $this->section('D3. Staff with no gender, rank, state, department or level');

        $empty = $this->new->table('staff')
            ->whereNull('sex')->whereNull('present_rank')->whereNull('state_of_origin')
            ->whereNull('department')->whereNull('level');
        $count = (clone $empty)->count();
        $this->line("New database: {$count} staff");

        if ($count === 0 || ! $this->old) {
            return;
        }

        $sample = (clone $empty)->orderBy('service_no')->limit((int) $this->option('samples'))->pluck('service_no')->all();
        $this->line('Sample service numbers: '.implode(', ', $sample));

        // How many of those service numbers carry the same fields in the old table.
        $filled = 0;
        $checked = 0;
        (clone $empty)->select('service_no')->orderBy('service_no')->chunk(1000, function ($rows) use (&$filled, &$checked) {
            $numbers = $rows->pluck('service_no')->all();
            $checked += count($numbers);
            $filled += $this->old->table('staff')->whereIn('serviceNo', $numbers)
                ->where(function ($q) {
                    foreach (['sex', 'presentRank', 'stateOfOrigin', 'dept', 'level'] as $column) {
                        $q->orWhere(fn ($w) => $w->whereNotNull($column)->whereRaw("TRIM({$column}) NOT IN ('', '0')"));
                    }
                })
                ->count();
        });
        $this->line("Of these, {$filled} of {$checked} have at least one of those fields in the old database".
            ($filled > 0 ? ' (the migration missed them)' : ' (empty in the old system too)'));

        $deleted = $this->old->table('staff')->whereIn('serviceNo', $sample)->pluck('deleted', 'serviceNo')->all();
        $this->line('Old "deleted" flag for the sample: '.json_encode($deleted));
    }

    /** D4: posting, zone and status values in the old database against the new reference tables. */
    private function postings(): void
    {
        $this->section('D4. Postings and zones');

        $this->table(['posting_category (new)', 'staff'], $this->new->table('staff')
            ->selectRaw("COALESCE(posting_category, '(none)') as v, COUNT(*) as c")->groupBy('posting_category')
            ->orderByDesc('c')->get()->map(fn ($r) => [$r->v, $r->c])->all());
        $this->line('New zones table rows: '.$this->countOrDash('zones').'; staff with zone_id: '.
            $this->new->table('staff')->whereNotNull('zone_id')->count());

        if (! $this->old) {
            return;
        }

        foreach (['presentZone', 'assigned_state', 'prison'] as $column) {
            if (! $this->old->getSchemaBuilder()->hasColumn('staff', $column)) {
                $this->line("Old staff.{$column}: column not found");

                continue;
            }
            $rows = $this->old->table('staff')
                ->selectRaw("COALESCE(NULLIF(TRIM({$column}), ''), '(empty)') as v, COUNT(*) as c")
                ->groupBy('v')->orderByDesc('c')->limit(25)->get();
            $this->table(["old staff.{$column} (top 25)", 'staff'], $rows->map(fn ($r) => [$r->v, $r->c])->all());
        }

        $this->line('Old columns that may hold postings, zones or status: '.implode(', ', array_filter(
            $this->old->getSchemaBuilder()->getColumnListing('staff'),
            fn (string $c) => preg_match('/zone|post|command|station|prison|state|status|retir|exit|deleted|active|directorate|distribution/i', $c) === 1,
        )));
    }

    /** D5: ages, against status, in both databases. */
    private function ages(): void
    {
        $this->section('D5. Ages');

        $today = Carbon::today();
        $buckets = [
            'no date of birth' => fn ($q) => $q->whereNull('dob'),
            'under 18' => fn ($q) => $q->where('dob', '>', $today->copy()->subYears(18)->toDateString()),
            '60 or over' => fn ($q) => $q->where('dob', '<=', $today->copy()->subYears(60)->toDateString()),
            '65 or over' => fn ($q) => $q->where('dob', '<=', $today->copy()->subYears(65)->toDateString()),
            'appointed 35+ years ago' => fn ($q) => $q->where('date_of_first_appointment', '<=', $today->copy()->subYears(35)->toDateString()),
        ];
        $rows = [];
        foreach ($buckets as $label => $where) {
            $query = $where($this->new->table('staff'));
            $rows[] = [$label, (clone $query)->count(), (clone $query)->where('status', 1)->count()];
        }
        $this->table(['New database', 'staff', 'with status = 1'], $rows);

        if ($this->old && $this->old->getSchemaBuilder()->hasColumn('staff', 'dob')) {
            $over60 = $this->new->table('staff')->where('dob', '<=', $today->copy()->subYears(60)->toDateString())
                ->orderBy('service_no')->limit((int) $this->option('samples'))->pluck('service_no')->all();
            $same = $this->old->table('staff')->whereIn('serviceNo', $over60)->pluck('dob', 'serviceNo')
                ->map(fn ($dob) => $dob === null ? 'null' : 'set')->all();
            $this->line('Over-60 sample in the old database (dob set/null only): '.json_encode($same));
        }
    }

    /** D6: status and deleted values, to see which rows the dashboard leaves out. */
    private function statusCounts(): void
    {
        $this->section('D6. Status values');

        $this->table(['new staff.status', 'staff'], $this->new->table('staff')
            ->selectRaw("COALESCE(CAST(status AS CHAR), '(null)') as v, COUNT(*) as c")->groupBy('status')
            ->get()->map(fn ($r) => [$r->v, $r->c])->all());
        $this->line('New total: '.$this->new->table('staff')->count());

        if (! $this->old) {
            return;
        }

        foreach (['status', 'deleted'] as $column) {
            if ($this->old->getSchemaBuilder()->hasColumn('staff', $column)) {
                $this->table(["old staff.{$column}", 'staff'], $this->old->table('staff')
                    ->selectRaw("COALESCE(CAST({$column} AS CHAR), '(null)') as v, COUNT(*) as c")->groupBy($column)
                    ->get()->map(fn ($r) => [$r->v, $r->c])->all());
            }
        }
        $this->line('Old total: '.$this->old->table('staff')->count());

        $odd = $this->new->table('staff')->where(fn ($q) => $q->whereNull('status')->orWhere('status', '!=', 1))
            ->orderBy('service_no')->limit((int) $this->option('samples'))->pluck('status', 'service_no')->all();
        $this->line('Staff not counted as active (sample, service_no => status): '.json_encode($odd));
    }

    private function section(string $title): void
    {
        $this->newLine();
        $this->info($title);
    }

    private function countOrDash(string $table): string
    {
        return $this->new->getSchemaBuilder()->hasTable($table) ? (string) $this->new->table($table)->count() : '-';
    }
}
