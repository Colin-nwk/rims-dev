<?php

namespace App\Support;

/**
 * Department names agreed by the owner (18 Dec 2026): each canonical name with the spellings
 * that mean the same department. Matching ignores case, spaces and punctuation, so
 * "Works and Logistics " and "WORKS & LOGISTICS" need no entry of their own beyond the words
 * that differ. Departments not listed here are only merged when they differ by case or
 * punctuation (see LegacyStaffValues::departmentKey).
 */
final class LegacyDepartments
{
    /** @var array<string, list<string>> canonical name => other spellings */
    public const GROUPS = [
        'Intelligence & Investigation' => ['Intelligent and investigation'],
        'K9 Unit' => ['K -9unit', 'K-9 Unit'],
        'LOG' => [],
        'MED' => [],
        'NCoS' => ["NCO's", 'NCoS', 'NCOS', 'NcOS'],
        'NCoS Canine Unit' => ['NCOS CANINE UNIT'],
        'NCoS Operations' => ['NCoS/ operations'],
        'Nigerian Correctional Service' => [
            'Nigeria correctional service', 'Nigerian Corectional Service', 'NIGERIAN CORRECTION SERVICE',
            'Nigeria correctional services', 'Nigerian correctional services',
        ],
        'Non-Custodial' => ['Non Custodial', 'NON Custodian'],
        'Nurse' => ['NURSE.'],
        'General Duty' => ['Ncos General Duty'],
        'Operations/Canine' => ['Operation', 'Operations', 'Operation/ Canine'],
        'Public Health' => ['P/H', 'PH'],
        'Procurement' => [],
        'Public Relations' => ['Public Relations Department'],
        'Record Office' => [],
        'Stores' => ["STORE'S"],
        'Training & Staff Development' => ['TRANING, STAFF DEVELOPMENT'],
        'Veterinary Services' => ['VET SERVICES', 'Veterinary service', 'Veterinary'],
        'Welfare' => ['W/L', 'WEL', 'WELF', 'Welfare unit'],
        'Works & Logistics' => ['WORKS', 'WORKS/LOGISTICS', 'WORKS AND LOGISTIC', 'Work and logistics', 'Works and Logistics'],
        'Prison' => [],
    ];

    /** @var array<string, string>|null spelling key => canonical name */
    private static ?array $byKey = null;

    /** The agreed name for this department, or null when it is not on the list. */
    public static function canonical(mixed $value): ?string
    {
        $key = LegacyStaffValues::departmentKey($value);

        return $key === null ? null : (self::keys()[$key] ?? null);
    }

    /**
     * Spelling key => canonical name. A spelling listed under two names is a mistake in the list.
     *
     * @return array<string, string>
     */
    public static function keys(): array
    {
        if (self::$byKey !== null) {
            return self::$byKey;
        }

        $map = [];
        foreach (self::GROUPS as $canonical => $spellings) {
            foreach ([$canonical, ...$spellings] as $spelling) {
                $key = LegacyStaffValues::departmentKey($spelling);
                if (isset($map[$key]) && $map[$key] !== $canonical) {
                    throw new \LogicException("Department spelling [{$spelling}] is listed under both [{$map[$key]}] and [{$canonical}].");
                }
                $map[$key] = $canonical;
            }
        }

        return self::$byKey = $map;
    }
}
