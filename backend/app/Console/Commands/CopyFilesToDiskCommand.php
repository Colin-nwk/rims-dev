<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;

/**
 * Copy stored files from one disk to another, e.g. from local storage to ncos-cdn before
 * switching PUBLIC_DISK=cdn. Paths stay the same, so database records need no change.
 * Safe to run again: files already on the target with the same size are skipped.
 */
class CopyFilesToDiskCommand extends Command
{
    protected $signature = 'files:copy-to-disk
                            {--from=public_local : Disk to copy from}
                            {--to=cdn : Disk to copy to}
                            {--prefix= : Only copy files under this folder, e.g. photos}
                            {--dry-run : List what would be copied without copying}';

    protected $description = 'Copy stored files to another disk (e.g. local storage to ncos-cdn), skipping ones already there';

    public function handle(): int
    {
        $fromName = (string) $this->option('from');
        $toName = (string) $this->option('to');
        $prefix = trim((string) $this->option('prefix'), '/');
        $dryRun = (bool) $this->option('dry-run');

        foreach ([$fromName, $toName] as $diskName) {
            if (! config("filesystems.disks.{$diskName}")) {
                $this->error("There is no disk named \"{$diskName}\" in config/filesystems.php.");

                return self::FAILURE;
            }
        }

        if ($fromName === $toName || config("filesystems.disks.{$fromName}") === config("filesystems.disks.{$toName}")) {
            $this->error("\"{$fromName}\" and \"{$toName}\" are the same storage. Choose a different --to disk.");

            return self::FAILURE;
        }

        $from = Storage::disk($fromName);
        $to = Storage::disk($toName);

        $paths = array_values(array_filter(
            $from->allFiles($prefix),
            fn (string $path): bool => ! str_starts_with(basename($path), '.'),
        ));

        $this->info(sprintf('%s %d file(s) from "%s" to "%s"%s.', $dryRun ? 'Checking' : 'Copying', count($paths), $fromName, $toName, $prefix !== '' ? " under {$prefix}/" : ''));

        $copied = 0;
        $skipped = 0;
        $failures = [];

        $this->withProgressBar($paths, function (string $path) use ($from, $to, $dryRun, &$copied, &$skipped, &$failures): void {
            if ($this->alreadyCopied($from, $to, $path)) {
                $skipped++;

                return;
            }

            if ($dryRun) {
                $copied++;

                return;
            }

            $error = $this->copyFile($from, $to, $path);

            if ($error === null) {
                $copied++;
            } else {
                $failures[$path] = $error;
            }
        });

        $this->newLine(2);
        $this->info(sprintf('%s: %d, already there: %d, failed: %d.', $dryRun ? 'Would copy' : 'Copied', $copied, $skipped, count($failures)));

        foreach ($failures as $path => $error) {
            $this->error("  {$path}: {$error}");
        }

        return $failures === [] ? self::SUCCESS : self::FAILURE;
    }

    private function alreadyCopied(Filesystem $from, Filesystem $to, string $path): bool
    {
        try {
            return $to->exists($path) && $to->size($path) === $from->size($path);
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Copy one file as a stream. Returns null on success or a short reason on failure.
     */
    private function copyFile(Filesystem $from, Filesystem $to, string $path): ?string
    {
        try {
            $stream = $from->readStream($path);

            if (! is_resource($stream)) {
                return 'could not be read';
            }

            $written = $to->writeStream($path, $stream);

            if (is_resource($stream)) {
                fclose($stream);
            }

            if (! $written) {
                return 'could not be written to the target disk';
            }

            if ($to->size($path) !== $from->size($path)) {
                return 'size on the target does not match after copying';
            }

            return null;
        } catch (\Throwable $e) {
            return $e->getMessage();
        }
    }
}
