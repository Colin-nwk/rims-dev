<?php

namespace App\Support;

use App\Services\PostingResolver;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Converts legacy location columns (assigned_state, initial_command, present_command, prison)
 * into the category-driven current posting plus an initial staff_postings history row.
 *
 * Used when importing legacy SQL dumps whose INSERT statements still name the old columns:
 * call addLegacyColumns() before importing, run() after, then dropLegacyColumns().
 */
class LegacyPostingBackfill
{
    /** @var list<string> */
    public const LEGACY_COLUMNS = ['assigned_state', 'initial_command', 'present_command'];

    public static function addLegacyColumns(): void
    {
        $missing = array_values(array_filter(self::LEGACY_COLUMNS, fn (string $column) => ! Schema::hasColumn('staff', $column)));

        if ($missing === []) {
            return;
        }

        Schema::table('staff', function (Blueprint $table) use ($missing) {
            foreach ($missing as $column) {
                $table->unsignedBigInteger($column)->nullable();
            }
        });
    }

    public static function dropLegacyColumns(): void
    {
        $present = array_values(array_filter(self::LEGACY_COLUMNS, fn (string $column) => Schema::hasColumn('staff', $column)));

        if ($present !== []) {
            Schema::table('staff', fn (Blueprint $table) => $table->dropColumn($present));
        }
    }

    /**
     * Categorise staff that have no posting yet, then seed their first history row.
     * Legacy state id 38 was the "National Headquarters" pseudo-state.
     */
    public static function run(): void
    {
        $hq = PostingResolver::LEGACY_HEADQUARTERS_STATE_ID;
        $validStates = DB::table('states')->select('id');
        $validPrisons = DB::table('prisons')->select('id');
        $uncategorised = fn () => DB::table('staff')->whereNull('posting_category');

        $uncategorised()->whereIn('prison', $validPrisons)->update([
            'posting_category' => PostingResolver::CUSTODIAL_CENTER,
            'posting_state_id' => DB::raw('(SELECT prisons.state_id FROM prisons WHERE prisons.id = staff.prison)'),
        ]);

        $uncategorised()->where('assigned_state', $hq)->update([
            'posting_category' => PostingResolver::HEADQUARTERS,
            'posting_state_id' => null,
        ]);

        $uncategorised()->whereIn('assigned_state', $validStates)->update([
            'posting_category' => PostingResolver::STATE,
            'posting_state_id' => DB::raw('assigned_state'),
        ]);

        // Many imported records only carry the present command (a state id).
        $uncategorised()->where('present_command', $hq)->update([
            'posting_category' => PostingResolver::HEADQUARTERS,
            'posting_state_id' => null,
        ]);

        $uncategorised()->whereIn('present_command', $validStates)->update([
            'posting_category' => PostingResolver::STATE,
            'posting_state_id' => DB::raw('present_command'),
        ]);

        self::syncDerivedColumns();
        self::seedHistory();
    }

    /**
     * Zone follows the posting state; headquarters has neither. Institutes only belong to institute postings.
     */
    public static function syncDerivedColumns(): void
    {
        DB::table('staff')->whereNotNull('posting_state_id')->update([
            'zone_id' => DB::raw('(SELECT states.zone_id FROM states WHERE states.id = staff.posting_state_id)'),
        ]);

        DB::table('staff')->where('posting_category', PostingResolver::HEADQUARTERS)->update([
            'posting_state_id' => null,
            'zone_id' => null,
        ]);

        DB::table('staff')
            ->whereNotNull('training_institute_id')
            ->where(fn ($q) => $q->whereNull('posting_category')->orWhere('posting_category', '!=', PostingResolver::SPECIAL_INSTITUTE))
            ->update(['training_institute_id' => null]);
    }

    /**
     * One active history row per categorised staff member without one, and the staff station label.
     */
    public static function seedHistory(): void
    {
        $states = DB::table('states')->pluck('state', 'id');
        $prisons = DB::table('prisons')->pluck('prison_name', 'id');
        $zones = DB::table('zones')->pluck('zone', 'id');
        $institutes = DB::table('training_institutes')->pluck('name', 'id');
        $now = now();

        DB::table('staff')
            ->whereNotNull('posting_category')
            ->whereNotExists(fn ($q) => $q->select(DB::raw(1))
                ->from('staff_postings')
                ->whereColumn('staff_postings.service_no', 'staff.service_no')
                ->where('staff_postings.status', 'active'))
            ->select(['id', 'service_no', 'posting_category', 'posting_state_id', 'zone_id', 'prison', 'training_institute_id', 'command_post_date'])
            ->orderBy('id')
            ->chunkById(1000, function ($rows) use ($states, $prisons, $zones, $institutes, $now) {
                $inserts = [];
                foreach ($rows as $row) {
                    $stateName = $states[$row->posting_state_id] ?? null;
                    $label = match ($row->posting_category) {
                        PostingResolver::HEADQUARTERS => PostingResolver::HEADQUARTERS_LABEL,
                        PostingResolver::ZONE => isset($zones[$row->zone_id]) ? 'Zone '.$zones[$row->zone_id] : null,
                        PostingResolver::STATE => $stateName ? $stateName.' Command' : null,
                        PostingResolver::CUSTODIAL_CENTER => trim(($prisons[$row->prison] ?? 'Custodial Center').($stateName ? ', '.$stateName : '')),
                        PostingResolver::SPECIAL_INSTITUTE => $institutes[$row->training_institute_id] ?? null,
                        default => null,
                    };
                    $hasDate = $row->command_post_date && ! str_starts_with((string) $row->command_post_date, '0000');

                    $inserts[] = [
                        'service_no' => $row->service_no,
                        'posting_category' => $row->posting_category,
                        'zone_id' => $row->posting_category === PostingResolver::ZONE ? $row->zone_id : null,
                        'state_id' => $row->posting_state_id,
                        'prison_id' => $row->posting_category === PostingResolver::CUSTODIAL_CENTER ? $row->prison : null,
                        'training_institute_id' => $row->posting_category === PostingResolver::SPECIAL_INSTITUTE ? $row->training_institute_id : null,
                        'station_name' => $label,
                        'start_date' => $hasDate ? $row->command_post_date : null,
                        'status' => 'active',
                        'reason' => 'Initial posting (migrated)',
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }

                if ($inserts !== []) {
                    DB::table('staff_postings')->insert($inserts);
                }
            });

        DB::table('staff')->whereNotNull('posting_category')->update([
            'station' => DB::raw("(SELECT sp.station_name FROM staff_postings sp WHERE sp.service_no = staff.service_no AND sp.status = 'active' ORDER BY sp.id DESC LIMIT 1)"),
        ]);
    }
}
