<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Rewrites staff.state_of_origin and staff.lga to the exact names in the states / lga
 * lookup tables (legacy data is upper-cased and uses a few aliases).
 * Values that match nothing are left untouched.
 */
class StaffOriginNormalizer
{
    /**
     * Legacy spellings that don't match a state name by case alone.
     *
     * @var array<string, string>
     */
    public const STATE_ALIASES = [
        'FCT' => 'F.C.T.',
        'F.C.T' => 'F.C.T.',
        'ABUJA' => 'F.C.T.',
        'FEDERAL CAPITAL TERRITORY' => 'F.C.T.',
        'IKITI' => 'Ekiti',
        'YOLA' => 'Adamawa',
    ];

    /**
     * @return array{states: int, lgas: int}
     */
    public static function run(): array
    {
        return [
            'states' => self::normalizeStates(),
            'lgas' => self::normalizeLgas(),
        ];
    }

    public static function canonicalState(?string $value): ?string
    {
        if ($value === null || trim($value) === '') {
            return null;
        }

        $key = strtoupper(trim($value));
        $states = DB::table('states')->pluck('state')->mapWithKeys(fn (string $state) => [strtoupper($state) => $state]);

        return $states[$key] ?? (isset(self::STATE_ALIASES[$key]) ? $states[strtoupper(self::STATE_ALIASES[$key])] ?? null : null);
    }

    private static function normalizeStates(): int
    {
        $updated = 0;

        DB::table('staff')->whereNotNull('state_of_origin')->distinct()->pluck('state_of_origin')
            ->each(function (string $value) use (&$updated) {
                $canonical = self::canonicalState($value);
                // A plain comparison also catches every casing variant on MySQL (case-insensitive collation).
                if ($canonical !== null) {
                    $updated += DB::table('staff')->where('state_of_origin', $value)->update(['state_of_origin' => $canonical]);
                }
            });

        return $updated;
    }

    private static function normalizeLgas(): int
    {
        $stateIds = DB::table('states')->pluck('id', 'state');
        $lgaTable = DB::getSchemaBuilder()->hasTable('lga') ? 'lga' : 'lgas';
        $lgasByState = DB::table($lgaTable)->get(['state_id', 'lga'])
            ->groupBy('state_id')
            ->map(fn ($rows) => $rows->mapWithKeys(fn ($row) => [strtoupper(trim($row->lga)) => $row->lga]));
        $updated = 0;

        DB::table('staff')->whereNotNull('lga')->whereNotNull('state_of_origin')
            ->select('state_of_origin', 'lga')->distinct()->get()
            ->each(function ($pair) use ($stateIds, $lgasByState, &$updated) {
                $stateId = $stateIds[$pair->state_of_origin] ?? null;
                $canonical = $stateId ? ($lgasByState[$stateId][strtoupper(trim($pair->lga))] ?? null) : null;

                if ($canonical !== null) {
                    $updated += DB::table('staff')
                        ->where('state_of_origin', $pair->state_of_origin)
                        ->where('lga', $pair->lga)
                        ->update(['lga' => $canonical]);
                }
            });

        return $updated;
    }
}
