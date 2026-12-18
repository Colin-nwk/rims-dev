<?php

namespace App\Services;

use App\Models\Staff;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The staff directory as a CSV file, written on the server row by row.
 *
 * Replaces building the file in the browser from 5,000-row JSON pages (about 40 MB of JSON and
 * 35 s for all staff). Only the exported columns are read, a thousand staff at a time, so
 * memory stays flat whatever the number of rows.
 */
class StaffDirectoryExport
{
    private const CHUNK = 1000;

    /** Staff columns read from the database (the CSV columns plus what they are worked out from). */
    private const STAFF_COLUMNS = [
        'id', 'service_no', 'surname', 'first_name', 'other_names', 'email', 'phone_number', 'sex',
        'dob', 'state_of_origin', 'lga', 'present_rank', 'initial_rank', 'level', 'step',
        'department', 'duty', 'station', 'date_of_first_appointment', 'present_appointment_date',
        'command_post_date', 'file_no', 'ippis', 'status', 'is_verified', 'created_at',
    ];

    /** Detail columns anyone allowed to export can see. */
    private const DETAIL_COLUMNS = ['place_of_birth', 'blood_group', 'genotype', 'marital_status'];

    /** Identity, address, pension, bank and next-of-kin columns: only with staff.export_sensitive. */
    private const SENSITIVE_DETAIL_COLUMNS = [
        'nin', 'bvn', 'contact_address', 'permanent_home_address', 'pfa_name', 'pension_pin',
        'next_of_kin_name', 'next_of_kin_phone', 'next_of_kin_relationship', 'bank_name',
        'account_number', 'account_name',
    ];

    /**
     * CSV heading => where the value comes from, in file order.
     *
     * @return array<string, string>
     */
    public static function columns(bool $includeSensitive): array
    {
        $columns = [
            'Service Number' => 'service_no',
            'Surname' => 'surname',
            'First Name' => 'first_name',
            'Other Names' => 'other_names',
            'Email' => 'email',
            'Phone Number' => 'phone_number',
            'Sex' => 'sex',
            'Date of Birth' => 'dob',
            'State of Origin' => 'state_of_origin',
            'LGA' => 'lga',
            'Present Rank' => 'present_rank_name',
            'Initial Rank' => 'initial_rank_name',
            'Level' => 'level',
            'Step' => 'step',
            'Department' => 'department',
            'Duty' => 'duty',
            'Current Posting' => 'station',
            'Date of First Appointment' => 'date_of_first_appointment',
            'Present Appointment Date' => 'present_appointment_date',
            'Posting Date' => 'command_post_date',
            'File Number' => 'file_no',
            'IPPIS' => 'ippis',
            'Status' => 'status',
            'Verified' => 'is_verified',
            'Retirement Date' => 'retirement_date_formatted',
            'NIN' => 'details.nin',
            'BVN' => 'details.bvn',
            'Place of Birth' => 'details.place_of_birth',
            'Contact Address' => 'details.contact_address',
            'Permanent Home Address' => 'details.permanent_home_address',
            'Blood Group' => 'details.blood_group',
            'Genotype' => 'details.genotype',
            'Marital Status' => 'details.marital_status',
            'PFA Name' => 'details.pfa_name',
            'Pension PIN' => 'details.pension_pin',
            'Next of Kin Name' => 'details.next_of_kin_name',
            'Next of Kin Phone' => 'details.next_of_kin_phone',
            'Next of Kin Relationship' => 'details.next_of_kin_relationship',
            'Bank Name' => 'details.bank_name',
            'Account Number' => 'details.account_number',
            'Account Name' => 'details.account_name',
            'Created At' => 'created_at',
        ];

        if ($includeSensitive) {
            return $columns;
        }

        $hidden = array_map(fn (string $column): string => "details.{$column}", self::SENSITIVE_DETAIL_COLUMNS);

        return array_filter($columns, fn (string $source): bool => ! in_array($source, $hidden, true));
    }

    /**
     * @param  array<string, mixed>  $filters  the directory's filters (same names as the list)
     */
    public function query(array $filters, bool $includeSensitive): Builder
    {
        $details = $includeSensitive
            ? [...self::DETAIL_COLUMNS, ...self::SENSITIVE_DETAIL_COLUMNS]
            : self::DETAIL_COLUMNS;

        return Staff::query()
            ->select(self::STAFF_COLUMNS)
            // The model appends computed attributes to every row; the export reads only its own.
            ->setEagerLoads([])
            ->with([
                'details:'.implode(',', ['service_no', ...$details]),
                'presentRank:id,title',
                'initialRank:id,title',
            ])
            ->filter($filters);
    }

    public function download(Builder $query, bool $includeSensitive, string $fileName): StreamedResponse
    {
        $columns = self::columns($includeSensitive);

        return response()->streamDownload(function () use ($query, $columns): void {
            // All staff take longer than PHP's default 30 s. PHP-FPM's request_terminate_timeout
            // (docker/php-fpm-pool.conf) remains the hard limit.
            set_time_limit(0);
            $out = fopen('php://output', 'wb');
            // Byte order mark: Excel then reads the file as UTF-8 (names with accents, etc.).
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, array_keys($columns));

            foreach ($query->lazy(self::CHUNK) as $staff) {
                fputcsv($out, array_map(
                    fn (string $source): string => $this->cell($this->value($staff, $source)),
                    array_values($columns),
                ));
            }

            fclose($out);
        }, $fileName, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function value(Staff $staff, string $source): mixed
    {
        if (str_starts_with($source, 'details.')) {
            // Read straight from the loaded relation (data_get walks the path for every cell).
            return $staff->getRelation('details')?->getAttribute(substr($source, 8));
        }

        return match ($source) {
            'present_rank_name' => $staff->getRelation('presentRank')?->title,
            'initial_rank_name' => $staff->getRelation('initialRank')?->title,
            'is_verified' => $staff->is_verified ? 'Yes' : 'No',
            'created_at' => $staff->created_at?->format('Y-m-d H:i:s'),
            default => $staff->getAttribute($source),
        };
    }

    /**
     * One CSV cell. Dates become plain days, and text that a spreadsheet would run as a formula
     * (starting with = + - @, tab or carriage return, other than a plain number) is prefixed with a quote so it stays text.
     */
    private function cell(mixed $value): string
    {
        if ($value === null) {
            return '';
        }
        if ($value instanceof DateTimeInterface) {
            return $value->format('Y-m-d');
        }
        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        $text = (string) $value;

        // Account, phone, NIN and similar numbers: Excel would drop a leading zero or round long
        // ones, so write them as ="0123…", which Excel shows as the text itself.
        if (preg_match('/^\d+$/', $text) === 1 && ($text[0] === '0' || strlen($text) > 11)) {
            return '="'.$text.'"';
        }

        if ($text === '' || ! in_array($text[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            return $text;
        }

        // Phone numbers like +234 803 000 0000 can't run anything: leave them as they are.
        return preg_match('/^[+-][\d\s().-]*$/', $text) === 1 ? $text : "'".$text;
    }
}
