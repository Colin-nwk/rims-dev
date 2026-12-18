<?php

namespace App\Support;

use App\Casts\Encrypted;
use App\Models\StaffDetail;

/**
 * Shared clean-up rules for values copied from the old RIMS, used by the migration and by
 * rims:repair-staff-data so both write the same thing.
 */
class LegacyStaffValues
{
    /**
     * staff_details columns that StaffDetail stores encrypted. A raw insert must encrypt
     * these itself, because it does not go through the model's casts.
     *
     * @return list<string>
     */
    public static function encryptedDetailColumns(): array
    {
        $columns = [];
        foreach ((new StaffDetail)->getCasts() as $column => $cast) {
            if ($cast === Encrypted::class) {
                $columns[] = $column;
            }
        }

        return $columns;
    }

    /** Trimmed text, or null when empty. */
    public static function text(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }

    /** Encrypt for an Encrypted-cast column the same way the cast does; empty stays null. */
    public static function encrypted(mixed $value): ?string
    {
        $value = self::text($value);

        return $value === null ? null : encrypt($value);
    }

    /** The old system stored M, F, male, female… The app filters and forms use Male / Female. */
    public static function gender(mixed $value): ?string
    {
        $value = self::text($value);
        if ($value === null) {
            return null;
        }

        return match (strtolower($value)) {
            'm', 'male' => 'Male',
            'f', 'female' => 'Female',
            default => $value,
        };
    }

    /**
     * Free-text staff_details columns the old system filled with "0" when empty. Encrypted ones
     * are compared after decrypting.
     *
     * @return list<string>
     */
    public static function freeTextDetailColumns(): array
    {
        return [
            'pfa_name', 'pension_pin', 'ippis', 'nin', 'bvn', 'place_of_birth', 'permanent_home_address',
            'contact_address', 'blood_group', 'genotype', 'complexion', 'hair_colour', 'deformity',
            'previous_convictions', 'next_of_kin_name', 'next_of_kin_phone', 'next_of_kin_relationship',
            'next_of_kin_address', 'next_of_kin2_name', 'next_of_kin2_phone', 'next_of_kin2_relationship',
            'next_of_kin2_address', 'marital_status', 'spouse_name', 'spouse_phone', 'bank_name',
            'account_number', 'account_name',
        ];
    }

    /** Trimmed text; empty and the old "0" placeholder become null. */
    public static function freeText(mixed $value): ?string
    {
        $value = self::text($value);

        return $value === '0' ? null : $value;
    }

    /** Known marital statuses in one spelling; anything else is kept as it was for review. */
    public static function maritalStatus(mixed $value): ?string
    {
        $value = self::freeText($value);
        if ($value === null) {
            return null;
        }

        return match (strtolower($value)) {
            'single' => 'Single',
            'married' => 'Married',
            'divorced' => 'Divorced',
            'separated' => 'Separated',
            'widow', 'widower', 'widowed' => 'Widowed',
            default => $value,
        };
    }

    /** A rank or grade-level reference: the old system's 0 means "not set". */
    public static function reference(mixed $value): ?int
    {
        if ($value === null || trim((string) $value) === '' || ! is_numeric(trim((string) $value))) {
            return null;
        }

        $number = (int) $value;

        return $number > 0 ? $number : null;
    }

    /** A department as the owner's list names it; one that is not on the list is only trimmed. */
    public static function department(mixed $value): ?string
    {
        $value = self::text($value);

        return $value === null ? null : (LegacyDepartments::canonical($value) ?? $value);
    }

    /**
     * Department spellings that differ only in case, spaces or punctuation ("GD", "G/D", "gd.")
     * share this key. Merges that need judgement ("General Duty" vs "GD") are left to people.
     */
    public static function departmentKey(mixed $value): ?string
    {
        $value = self::text($value);
        if ($value === null) {
            return null;
        }

        // "NCOs" / "NCO's" are non-commissioned officers, not the Service (NCoS).
        if (preg_match("/^NCO['\x{2019}`]?s$/u", $value) === 1) {
            return 'NCO-RANKS';
        }

        $key = strtoupper((string) preg_replace('/[^A-Za-z0-9]/', '', $value));

        return $key === '' ? null : $key;
    }

    /**
     * Qualification types from the old system mapped onto the degree_types list the forms use.
     * Unknown values are kept (the forms still show them) so nothing is lost.
     */
    public static function qualificationType(mixed $value): ?string
    {
        $value = self::freeText($value);
        if ($value === null) {
            return null;
        }

        $key = strtolower((string) preg_replace('/[^A-Za-z]/', '', $value));

        return match ($key) {
            'bachelor', 'bachelors', 'bachelordegree', 'degree', 'bsc', 'ba', 'beng', 'btech' => 'Bachelor Degree',
            'master', 'masters', 'masterdegree', 'msc', 'ma', 'mba' => 'Master Degree',
            'phd', 'doctorate', 'doctoral' => 'Doctoral Degree PhD',
            'associate', 'associatedegree' => 'Associate Degree',
            'hnd' => 'Higher National Diploma HND',
            'ond', 'nd' => 'National Diploma ND',
            'pgd', 'pgdiploma' => 'Postgraduate Diploma PGD',
            'olevel', 'ssce', 'waec', 'neco', 'secondary' => 'Senior Secondary Certificate',
            'alevel' => 'GCE A Level',
            'fslc', 'primary' => 'Primary School Certificate',
            'diploma' => 'Diploma',
            'certificate' => 'Certificate',
            'professionalcertification', 'professional' => 'Professional Certification',
            default => $value,
        };
    }
}
