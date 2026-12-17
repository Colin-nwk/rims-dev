<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Copies the old RIMS system's staff photos and qualification attachments into the new storage.
 *
 * After `app:migrate-rims-data-command`, `staff.photo` and `staff_education.url` still hold the old
 * system's paths (for example `public/images/profile_img/869170042.jpeg`). This command finds each
 * file under the old system's folder, copies it to the target disk under `photos/` or `education/`,
 * and points the row at the new path. Rows already pointing at the new folders are skipped, so the
 * command can be run again after a later data migration.
 */
class ImportLegacyFilesCommand extends Command
{
    protected $signature = 'rims:import-legacy-files
                            {--source= : Folder of the old RIMS system (its public_html), mounted read-only}
                            {--disk=public : Disk to copy the files to}
                            {--only= : Import only "photos" or "education"}
                            {--clear-missing : Empty the column when the old file cannot be found}
                            {--dry-run : Report what would be copied without copying or updating anything}';

    protected $description = 'Copy staff photos and qualification attachments from the old RIMS folder into storage';

    /** Folders of the old system where a bare file name may be found. */
    protected const LEGACY_FOLDERS = [
        'public/images/profile_img',
        'public/uploaded_documents',
        'public/update_request_documents',
    ];

    protected string $source;

    public function handle(): int
    {
        $source = realpath((string) $this->option('source'));

        if ($this->option('source') === null || $source === false || ! is_dir($source)) {
            $this->error('Pass --source with the folder of the old RIMS system (its public_html).');

            return self::FAILURE;
        }

        $only = $this->option('only');
        if ($only !== null && ! in_array($only, ['photos', 'education'], true)) {
            $this->error('--only must be "photos" or "education".');

            return self::FAILURE;
        }

        $this->source = $source;
        $dryRun = (bool) $this->option('dry-run');

        if ($dryRun) {
            $this->warn('DRY RUN: nothing will be copied or updated.');
        }

        $failed = 0;

        if ($only === null || $only === 'photos') {
            $failed += $this->import('staff', 'photo', 'photos', 'photo', $dryRun);
        }

        if ($only === null || $only === 'education') {
            $failed += $this->import('staff_education', 'url', 'education', 'certificate', $dryRun);
        }

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }

    /**
     * Import the files referenced by one column. Returns the number of failed copies.
     */
    protected function import(string $table, string $column, string $directory, string $label, bool $dryRun): int
    {
        $disk = Storage::disk((string) $this->option('disk'));
        $copied = $missing = $failed = 0;
        $missingExamples = [];

        $this->newLine();
        $this->info("{$table}.{$column} → {$directory}/");

        DB::table($table)
            ->select(['id', 'service_no', $column])
            ->whereNotNull($column)
            ->where($column, '!=', '')
            ->where($column, 'not like', $directory.'/%')
            ->orderBy('id')
            ->chunkById(500, function ($rows) use ($table, $column, $directory, $label, $dryRun, $disk, &$copied, &$missing, &$failed, &$missingExamples) {
                foreach ($rows as $row) {
                    $sourceFile = $this->resolve((string) $row->{$column});

                    if ($sourceFile === null) {
                        $missing++;
                        if (count($missingExamples) < 10) {
                            $missingExamples[] = "{$row->service_no}: {$row->{$column}}";
                        }
                        if (! $dryRun && $this->option('clear-missing')) {
                            DB::table($table)->where('id', $row->id)->update([$column => null]);
                        }

                        continue;
                    }

                    if ($dryRun) {
                        $copied++;

                        continue;
                    }

                    $extension = strtolower(pathinfo($sourceFile, PATHINFO_EXTENSION)) ?: 'bin';
                    $serviceNo = preg_replace('/[^A-Za-z0-9_-]/', '_', (string) $row->service_no);
                    $target = "{$directory}/{$serviceNo}_{$label}_".Str::lower(Str::random(8)).".{$extension}";

                    try {
                        $stream = fopen($sourceFile, 'rb');
                        $disk->writeStream($target, $stream);
                        if (is_resource($stream)) {
                            fclose($stream);
                        }

                        if ($disk->size($target) !== filesize($sourceFile)) {
                            $disk->delete($target);
                            throw new \RuntimeException('size differs after copy');
                        }

                        DB::table($table)->where('id', $row->id)->update([$column => $target]);
                        $copied++;
                    } catch (Throwable $e) {
                        $failed++;
                        $this->error("  {$row->service_no}: {$row->{$column}} ({$e->getMessage()})");
                    }
                }
            });

        $this->line(sprintf('  %s: %d, not found: %d, failed: %d.', $dryRun ? 'Would copy' : 'Copied', $copied, $missing, $failed));

        foreach ($missingExamples as $example) {
            $this->line("    not found: {$example}");
        }

        return $failed;
    }

    /**
     * Find the old file for a stored value: a path relative to public_html, a URL, or a bare file name.
     * Only files inside the source folder are accepted.
     */
    protected function resolve(string $value): ?string
    {
        $path = parse_url($value, PHP_URL_PATH);
        $path = ltrim(str_replace('\\', '/', is_string($path) ? rawurldecode($path) : $value), '/');

        if ($path === '') {
            return null;
        }

        $candidates = [$path];
        foreach (self::LEGACY_FOLDERS as $folder) {
            $candidates[] = $folder.'/'.basename($path);
        }

        foreach ($candidates as $candidate) {
            $file = realpath($this->source.DIRECTORY_SEPARATOR.$candidate);

            if ($file !== false && is_file($file) && str_starts_with($file, $this->source.DIRECTORY_SEPARATOR)) {
                return $file;
            }
        }

        return null;
    }
}
