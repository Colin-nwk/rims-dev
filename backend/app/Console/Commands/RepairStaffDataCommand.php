<?php

namespace App\Console\Commands;

use App\Support\LegacyDepartments;
use App\Support\LegacyStaffValues;
use Illuminate\Console\Command;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Repairs staff data written by the first migration run:
 *  1. staff_details columns that should be encrypted were inserted as plain text, so the
 *     app could not read them (every read logged "Decryption failed").
 *  2. IPPIS was only copied into staff_details, never into staff.ippis, which sign-up and
 *     public complaints look up.
 *  3. staff.sex kept the old values (M, F, male…), so the Male / Female filter missed most staff.
 *  4. Empty values were copied as "0" (next of kin, addresses, ranks, level) and marital status
 *     kept mixed spellings.
 *  5. Departments are renamed by the owner's list (LegacyDepartments); any others that differ
 *     only in case or punctuation (GD, G/D, gd.) are merged into the most common spelling.
 *  6. Qualification types are mapped onto the degree_types list the forms use.
 *
 * Safe to run again: values that already decrypt are left alone, and only changed rows are written.
 */
class RepairStaffDataCommand extends Command
{
    protected $signature = 'rims:repair-staff-data
                            {--dry-run : Count what would change without writing anything}
                            {--chunk=500 : Rows per batch}
                            {--force : Skip the confirmation prompt}';

    protected $description = 'Encrypt plain-text staff details, copy IPPIS into staff, and normalise migrated values';

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $chunk = max(50, (int) $this->option('chunk'));
        $columns = LegacyStaffValues::encryptedDetailColumns();

        $this->info('Encrypted detail columns: '.implode(', ', $columns));

        if (! $dryRun && ! $this->option('force')
            && ! $this->confirm('Back up staff and staff_details first. Continue and write the changes?', false)) {
            $this->warn('Cancelled.');

            return self::SUCCESS;
        }

        $details = $this->repairDetails($columns, $chunk, $dryRun);
        $ippis = $this->fillStaffIppis($chunk, $dryRun);
        $gender = $this->normaliseGender($dryRun);
        $references = $this->clearZeroReferences($dryRun);
        $renamed = $this->applyDepartmentList($dryRun);
        $departments = $this->mergeDepartmentSpellings($dryRun);
        $qualifications = $this->mapQualificationTypes($chunk, $dryRun);

        $this->newLine();
        $this->table(['Step', 'Result'], [
            ['Detail rows changed', $details['rows']],
            ['Values encrypted', $details['encrypted']],
            ['Blank values set to NULL', $details['blanked']],
            ['Values already encrypted (left alone)', $details['already']],
            ['staff.ippis filled', $ippis['filled']],
            ['IPPIS shared by more than one staff (left empty)', $ippis['duplicates']],
            ['IPPIS already in use on another staff row (left empty)', $ippis['taken']],
            ['Gender rows normalised', $gender],
            ['"0" placeholders set to NULL in details', $details['zeros']],
            ['Marital statuses respelled', $details['marital']],
            ['Initial rank 0 set to NULL', $references['initial_rank']],
            ['Present rank 0 set to NULL', $references['present_rank']],
            ['Level 0 set to NULL', $references['level']],
            ['Department rows renamed by the agreed list', $renamed],
            ['Other department rows respelled', $departments['rows']],
            ['Qualification types mapped', $qualifications],
        ]);

        if ($departments['merges'] !== []) {
            $this->newLine();
            $this->info('Department spellings merged (kept => merged in):');
            foreach ($departments['merges'] as $kept => $merged) {
                $this->line("  {$kept} <= ".implode(' | ', $merged));
            }
        }

        if ($dryRun) {
            $this->warn('DRY RUN: nothing was written.');
        }

        return self::SUCCESS;
    }

    /**
     * @param  list<string>  $columns
     * @return array{rows: int, encrypted: int, blanked: int, already: int, zeros: int, marital: int}
     */
    private function repairDetails(array $columns, int $chunk, bool $dryRun): array
    {
        $stats = ['rows' => 0, 'encrypted' => 0, 'blanked' => 0, 'already' => 0, 'zeros' => 0, 'marital' => 0];
        $existing = Schema::getColumnListing('staff_details');
        $freeText = array_values(array_intersect(LegacyStaffValues::freeTextDetailColumns(), $existing));
        $plainFreeText = array_values(array_diff($freeText, $columns));
        $total = DB::table('staff_details')->count();
        $this->info("Checking {$total} staff_details rows…");
        $bar = $this->output->createProgressBar($total);

        DB::table('staff_details')
            ->select(array_merge(['id'], $columns, $plainFreeText))
            ->orderBy('id')
            ->chunkById($chunk, function ($rows) use ($columns, $freeText, $plainFreeText, $dryRun, &$stats, $bar) {
                $writes = [];

                foreach ($rows as $row) {
                    $changes = [];
                    foreach ($columns as $column) {
                        $raw = $row->{$column};
                        if ($raw === null) {
                            continue;
                        }
                        if ($this->decrypts($raw)) {
                            if (in_array($column, $freeText, true) && LegacyStaffValues::freeText(decrypt($raw)) === null) {
                                $changes[$column] = null;
                                $stats['zeros']++;
                            } else {
                                $stats['already']++;
                            }

                            continue;
                        }
                        $clean = in_array($column, $freeText, true)
                            ? LegacyStaffValues::freeText($raw)
                            : LegacyStaffValues::text($raw);
                        if ($clean === null) {
                            $changes[$column] = null;
                            $stats['blanked']++;
                        } else {
                            $changes[$column] = encrypt($clean);
                            $stats['encrypted']++;
                        }
                    }
                    foreach ($plainFreeText as $column) {
                        $raw = $row->{$column};
                        if ($raw === null) {
                            continue;
                        }
                        $clean = $column === 'marital_status'
                            ? LegacyStaffValues::maritalStatus($raw)
                            : LegacyStaffValues::freeText($raw);
                        if ($clean === $raw) {
                            continue;
                        }
                        $changes[$column] = $clean;
                        if ($clean === null) {
                            $stats['zeros']++;
                        } elseif ($column === 'marital_status') {
                            $stats['marital']++;
                        }
                    }
                    if ($changes !== []) {
                        $writes[$row->id] = $changes;
                    }
                    $bar->advance();
                }

                $stats['rows'] += count($writes);
                if (! $dryRun && $writes !== []) {
                    DB::transaction(function () use ($writes) {
                        foreach ($writes as $id => $changes) {
                            DB::table('staff_details')->where('id', $id)->update($changes);
                        }
                    });
                }
            });

        $bar->finish();
        $this->newLine();

        return $stats;
    }

    /**
     * Copies IPPIS from staff_details into staff.ippis where it is empty. staff.ippis is
     * unique, so a number shared by several staff is left empty for someone to check.
     *
     * @return array{filled: int, duplicates: int, taken: int}
     */
    private function fillStaffIppis(int $chunk, bool $dryRun): array
    {
        $this->info('Reading IPPIS from staff_details…');

        // ippis => list of service numbers that carry it
        $owners = [];
        DB::table('staff_details')
            ->select('id', 'service_no', 'ippis')
            ->whereNotNull('ippis')
            ->orderBy('id')
            ->chunkById($chunk, function ($rows) use (&$owners) {
                foreach ($rows as $row) {
                    $ippis = $this->readEncrypted($row->ippis);
                    if ($ippis !== null && $row->service_no !== null) {
                        $owners[$ippis][] = $row->service_no;
                    }
                }
            });

        $inUse = DB::table('staff')->whereNotNull('ippis')->where('ippis', '!=', '')
            ->pluck('service_no', 'ippis')->all();

        $filled = $duplicates = $taken = 0;
        $toWrite = [];
        foreach ($owners as $ippis => $serviceNos) {
            $serviceNos = array_values(array_unique($serviceNos));
            if (count($serviceNos) > 1) {
                $duplicates += count($serviceNos);

                continue;
            }
            $serviceNo = $serviceNos[0];
            $ippis = (string) $ippis;
            if (isset($inUse[$ippis])) {
                if ($inUse[$ippis] !== $serviceNo) {
                    $taken++;
                }

                continue;
            }
            $toWrite[$serviceNo] = $ippis;
        }

        foreach (array_chunk($toWrite, $chunk, true) as $batch) {
            if (! $dryRun) {
                DB::transaction(function () use ($batch, &$filled) {
                    foreach ($batch as $serviceNo => $ippis) {
                        // PHP turns a numeric array key into an int, and MariaDB then compares the
                        // text column as a number (and fails on a value like '10646b').
                        $filled += DB::table('staff')
                            ->where('service_no', (string) $serviceNo)
                            ->where(fn ($q) => $q->whereNull('ippis')->orWhere('ippis', ''))
                            ->update(['ippis' => $ippis]);
                    }
                });
            } else {
                $filled += count($batch);
            }
        }

        return ['filled' => $filled, 'duplicates' => $duplicates, 'taken' => $taken];
    }

    private function normaliseGender(bool $dryRun): int
    {
        // Compare in PHP: the database collation may ignore case, which would hide 'male' vs 'Male'.
        $ids = ['Male' => [], 'Female' => []];
        DB::table('staff')
            ->select('id', 'sex')
            ->whereNotNull('sex')
            ->orderBy('id')
            ->chunkById(2000, function ($rows) use (&$ids) {
                foreach ($rows as $row) {
                    $target = LegacyStaffValues::gender($row->sex);
                    if (isset($ids[$target]) && $row->sex !== $target) {
                        $ids[$target][] = $row->id;
                    }
                }
            });

        $changed = 0;
        foreach ($ids as $target => $list) {
            foreach (array_chunk($list, 1000) as $batch) {
                $changed += $dryRun ? count($batch) : DB::table('staff')->whereIn('id', $batch)->update(['sex' => $target]);
            }
        }

        return $changed;
    }

    /** @return array{initial_rank: int, present_rank: int, level: int} */
    private function clearZeroReferences(bool $dryRun): array
    {
        $counts = [];
        foreach (['initial_rank', 'present_rank', 'level'] as $column) {
            $query = DB::table('staff')->where($column, '<=', 0);
            $counts[$column] = $dryRun ? $query->count() : $query->update([$column => null]);
        }

        return $counts;
    }

    /** Renames departments to the names on the agreed list (LegacyDepartments). */
    private function applyDepartmentList(bool $dryRun): int
    {
        $rows = 0;
        $this->exactSpellings('staff', 'department')->each(function ($row) use (&$rows, $dryRun) {
            $canonical = LegacyDepartments::canonical($row->department);
            if ($canonical === null || $canonical === $row->department) {
                return;
            }
            $query = $this->exactly('staff', 'department', $row->department);
            $rows += $dryRun ? (int) $row->total : $query->update(['department' => $canonical]);
        });

        return $rows;
    }

    /**
     * Rewrites department spellings that share a key (same letters and digits, ignoring case and
     * punctuation) to the most common spelling in that group.
     *
     * @return array{rows: int, merges: array<string, list<string>>}
     */
    private function mergeDepartmentSpellings(bool $dryRun): array
    {
        $groups = [];
        $this->exactSpellings('staff', 'department')
            ->each(function ($row) use (&$groups) {
                $key = LegacyStaffValues::departmentKey($row->department);
                if ($key !== null) {
                    $groups[$key][$row->department] = ($groups[$key][$row->department] ?? 0) + (int) $row->total;
                }
            });

        $rows = 0;
        $merges = [];
        foreach ($groups as $spellings) {
            // Most used first; on a tie, the trimmed spelling, then alphabetical, so reruns agree.
            uksort($spellings, fn ($a, $b) => [$spellings[$b], trim($a) !== $a, $a] <=> [$spellings[$a], trim($b) !== $b, $b]);
            $keep = trim((string) array_key_first($spellings));
            $others = array_values(array_filter(array_keys($spellings), fn ($spelling) => $spelling !== $keep));
            if ($others === []) {
                continue;
            }
            $merges[$keep] = $others;
            foreach ($others as $other) {
                $query = $this->exactly('staff', 'department', $other);
                $rows += $dryRun ? $query->count() : $query->update(['department' => $keep]);
            }
        }

        return ['rows' => $rows, 'merges' => $merges];
    }

    private function mapQualificationTypes(int $chunk, bool $dryRun): int
    {
        if (! Schema::hasTable('staff_education')) {
            return 0;
        }

        $changed = 0;
        $this->exactSpellings('staff_education', 'type')
            ->each(function ($row) use (&$changed, $dryRun) {
                $mapped = LegacyStaffValues::qualificationType($row->type);
                if ($mapped === null || $mapped === $row->type) {
                    return;
                }
                $query = $this->exactly('staff_education', 'type', $row->type);
                $changed += $dryRun ? (int) $row->total : $query->update(['type' => $mapped]);
            });

        return $changed;
    }

    /**
     * Each distinct value of a column with its row count. MariaDB's collation treats 'GD' and
     * 'gd ' as equal, so group by the exact bytes there.
     *
     * @return \Illuminate\Support\Collection<int, object>
     */
    private function exactSpellings(string $table, string $column)
    {
        $query = DB::table($table)->whereNotNull($column);
        if (DB::getDriverName() === 'sqlite') {
            return $query->select($column, DB::raw('COUNT(*) as total'))->groupBy($column)->get();
        }

        return $query->select(DB::raw("MIN({$column}) as {$column}"), DB::raw('COUNT(*) as total'))
            ->groupBy(DB::raw("BINARY {$column}"))
            ->get();
    }

    /** Rows whose column holds exactly this value (same bytes, case and spaces). */
    private function exactly(string $table, string $column, string $value): \Illuminate\Database\Query\Builder
    {
        return DB::getDriverName() === 'sqlite'
            ? DB::table($table)->where($column, $value)
            : DB::table($table)->whereRaw("BINARY {$column} = ?", [$value]);
    }

    private function decrypts(string $value): bool
    {
        try {
            decrypt($value);

            return true;
        } catch (DecryptException) {
            return false;
        }
    }

    /** Value of an Encrypted-cast column, whether it is already encrypted or still plain text. */
    private function readEncrypted(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        try {
            $value = decrypt($value);
        } catch (DecryptException) {
            // still plain text
        }

        return LegacyStaffValues::text($value);
    }
}
