<?php

namespace App\Console\Commands;

use App\Models\Staff;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

class MigrateStaffPhotosCommand extends Command
{
    protected $signature = 'staff:migrate-photos
                            {--dry-run : Preview changes without copying files or updating database}
                            {--batch-size=500 : Number of records to process per batch}
                            {--limit= : Total number of records to process}
                            {--offset=0 : Starting offset}
                            {--concurrency=25 : Parallel uploads when the target disk is S3/R2}
                            {--disk= : Target disk (defaults to "r2" when R2_BUCKET is configured, otherwise "public")}
                            {--stats : Show migration statistics only}
                            {--force : Skip confirmation prompt}';

    protected $description = 'Migrate staff photos from backend/pictures/ to storage system';

    protected string $sourceDirectory;

    protected string $targetDirectory = 'photos';

    protected string $disk = 'public';

    protected int $migratedCount = 0;

    protected int $skippedCount = 0;

    protected int $notFoundCount = 0;

    protected int $failedCount = 0;

    protected array $errors = [];

    protected array $notFoundServiceNos = [];

    public function handle(): int
    {
        $this->sourceDirectory = base_path('pictures');

        $this->disk = $this->option('disk')
            ?: (config('filesystems.disks.r2.bucket') ? 'r2' : 'public');

        if (! config("filesystems.disks.{$this->disk}")) {
            $this->error("Unknown disk: {$this->disk}");

            return self::FAILURE;
        }

        $this->info("Target disk: {$this->disk}");

        if (! File::isDirectory($this->sourceDirectory)) {
            $this->error("Source directory not found: {$this->sourceDirectory}");

            return self::FAILURE;
        }

        if ($this->option('stats')) {
            $this->showStatistics();

            return self::SUCCESS;
        }

        $this->info('Staff Photo Migration');
        $this->newLine();
        $this->showStatistics();
        $this->newLine();

        if ($this->option('dry-run')) {
            $this->warn('DRY RUN MODE - No files will be copied or database updated');
            $this->newLine();
        }

        if (! $this->option('force') && ! $this->option('no-interaction')) {
            if (! $this->confirm('Do you want to proceed with the migration?', true)) {
                $this->warn('Migration cancelled.');

                return self::SUCCESS;
            }
        }

        $this->processInBatches();

        return self::SUCCESS;
    }

    protected function showStatistics(): void
    {
        $totalStaff = Staff::count();

        $staffWithPhotos = Staff::whereNotNull('photo')
            ->where('photo', '!=', '')
            ->where('photo', 'like', 'photos/%')
            ->count();

        $sourceFiles = File::glob($this->sourceDirectory.DIRECTORY_SEPARATOR.'*.jpg');
        $sourceFileCount = count($sourceFiles);

        $sourceIndex = $this->buildSourceFileIndex($sourceFiles);

        $staffNeedingPhotos = Staff::where(function ($q) {
            $q->whereNull('photo')
                ->orWhere('photo', '')
                ->orWhere('photo', 'not like', 'photos/%');
        })->pluck('service_no')->toArray();

        $matchCount = 0;
        foreach ($staffNeedingPhotos as $serviceNo) {
            if ($this->findSourceFile($serviceNo, $sourceIndex)) {
                $matchCount++;
            }
        }

        $this->info('Migration Statistics:');
        $this->newLine();

        $this->table(
            ['Metric', 'Count'],
            [
                ['Total Staff Records', number_format($totalStaff)],
                ['Staff Already With Photos', number_format($staffWithPhotos)],
                ['Staff Needing Photos', number_format(count($staffNeedingPhotos))],
                ['Source Photos Available', number_format($sourceFileCount)],
                ['Unique Service Numbers in Source', number_format(count($sourceIndex))],
                ['Potential Matches Found', number_format($matchCount)],
            ]
        );
    }

    protected function buildSourceFileIndex(?array $files = null): array
    {
        if ($files === null) {
            $files = File::glob($this->sourceDirectory.DIRECTORY_SEPARATOR.'*.jpg');
        }

        $index = [];

        foreach ($files as $filePath) {
            $filename = pathinfo($filePath, PATHINFO_FILENAME);

            $serviceNo = $filename;

            if (preg_match('/^(.+?)b$/i', $filename, $matches)) {
                $serviceNo = $matches[1];
            }

            if (! isset($index[$serviceNo])) {
                $index[$serviceNo] = $filePath;
            } elseif (! preg_match('/b\.(jpg|jpeg)$/i', basename($filePath))) {
                $index[$serviceNo] = $filePath;
            }
        }

        return $index;
    }

    protected function findSourceFile(string $serviceNo, array $sourceIndex): ?string
    {
        return $sourceIndex[$serviceNo]
            ?? $sourceIndex[strtoupper($serviceNo)]
            ?? $sourceIndex[strtolower($serviceNo)]
            ?? null;
    }

    protected function processInBatches(): void
    {
        $batchSize = (int) $this->option('batch-size');
        $limit = $this->option('limit') ? (int) $this->option('limit') : null;
        $offset = (int) $this->option('offset');

        $this->info('Building source file index...');
        $sourceIndex = $this->buildSourceFileIndex();
        $this->info('Found '.count($sourceIndex).' unique service numbers in source directory.');
        $this->newLine();

        // Get IDs of staff needing photos upfront to avoid chunk() offset issues
        // when records are modified during iteration
        $this->info('Fetching staff IDs needing photo migration...');
        $query = Staff::where(function ($q) {
            $q->whereNull('photo')
                ->orWhere('photo', '')
                ->orWhere('photo', 'not like', 'photos/%');
        })
            ->orderBy('id');

        if ($offset > 0) {
            $query->offset($offset);
        }

        if ($limit) {
            $query->limit($limit);
        }

        $staffIds = $query->pluck('id')->toArray();

        $totalToProcess = count($staffIds);

        if ($totalToProcess === 0) {
            $this->info('No staff records need photo migration.');

            return;
        }

        $this->info("Processing {$totalToProcess} staff records...");
        $progressBar = $this->output->createProgressBar($totalToProcess);
        $progressBar->start();

        // Process in batches using the pre-fetched IDs
        $idChunks = array_chunk($staffIds, $batchSize);

        foreach ($idChunks as $idChunk) {
            $staffBatch = Staff::whereIn('id', $idChunk)->get();

            $this->processBatch($staffBatch, $sourceIndex);
            $progressBar->advance(count($idChunk));
        }

        $progressBar->finish();
        $this->newLine(2);

        $this->displayResults();
    }

    /**
     * Upload one batch of staff photos and update their `photo` column.
     */
    protected function processBatch($staffBatch, array $sourceIndex): void
    {
        $jobs = [];

        foreach ($staffBatch as $staff) {
            $serviceNo = $staff->service_no;
            $sourceFile = $this->findSourceFile($serviceNo, $sourceIndex);

            if (! $sourceFile) {
                $this->notFoundCount++;
                $this->notFoundServiceNos[] = $serviceNo;

                continue;
            }

            $extension = strtolower(pathinfo($sourceFile, PATHINFO_EXTENSION));
            $jobs[$staff->id] = [
                'service_no' => $serviceNo,
                'source' => $sourceFile,
                'target' => "{$this->targetDirectory}/{$serviceNo}_photo_".now()->timestamp.".{$extension}",
            ];
        }

        if (empty($jobs)) {
            return;
        }

        if ($this->option('dry-run')) {
            $this->migratedCount += count($jobs);

            return;
        }

        $succeeded = $this->isS3Disk()
            ? $this->uploadConcurrently($jobs)
            : $this->uploadSequentially($jobs);

        // One UPDATE per batch instead of one per staff. Leaves updated_at untouched.
        if (! empty($succeeded)) {
            $cases = '';
            $bindings = [];
            foreach ($succeeded as $id) {
                $cases .= ' WHEN ? THEN ?';
                $bindings[] = $id;
                $bindings[] = $jobs[$id]['target'];
            }
            $in = implode(',', array_fill(0, count($succeeded), '?'));
            DB::update(
                "UPDATE staff SET photo = CASE id{$cases} END WHERE id IN ({$in})",
                array_merge($bindings, $succeeded)
            );
            $this->migratedCount += count($succeeded);
        }
    }

    protected function isS3Disk(): bool
    {
        return config("filesystems.disks.{$this->disk}.driver") === 's3';
    }

    /**
     * Upload many files in parallel using the AWS SDK command pool.
     *
     * @return array<int> staff IDs that uploaded successfully
     */
    protected function uploadConcurrently(array $jobs): array
    {
        $client = Storage::disk($this->disk)->getClient();
        $bucket = config("filesystems.disks.{$this->disk}.bucket");
        $succeeded = [];

        // CommandPool passes a sequential index to its callbacks, so map it back to the staff ID.
        $ids = array_keys($jobs);

        $commands = (function () use ($jobs, $client, $bucket) {
            foreach ($jobs as $job) {
                yield $client->getCommand('PutObject', [
                    'Bucket' => $bucket,
                    'Key' => $job['target'],
                    'SourceFile' => $job['source'],
                    'ContentType' => 'image/jpeg',
                ]);
            }
        })();

        $pool = new \Aws\CommandPool($client, $commands, [
            'concurrency' => max(1, (int) $this->option('concurrency')),
            'fulfilled' => function ($result, $index) use (&$succeeded, $ids) {
                $succeeded[] = $ids[$index];
            },
            'rejected' => function ($reason, $index) use ($jobs, $ids) {
                $id = $ids[$index];
                $this->failedCount++;
                $this->errors[] = [
                    'service_no' => $jobs[$id]['service_no'],
                    'error' => $reason instanceof \Throwable ? $reason->getMessage() : (string) $reason,
                ];
            },
        ]);

        $pool->promise()->wait();

        return $succeeded;
    }

    protected function uploadSequentially(array $jobs): array
    {
        $succeeded = [];

        foreach ($jobs as $id => $job) {
            try {
                if (! Storage::disk($this->disk)->put($job['target'], File::get($job['source']))) {
                    throw new \Exception('Failed to write file to storage');
                }
                $succeeded[] = $id;
            } catch (\Exception $e) {
                $this->failedCount++;
                $this->errors[] = ['service_no' => $job['service_no'], 'error' => $e->getMessage()];
            }
        }

        return $succeeded;
    }

    protected function displayResults(): void
    {
        $this->info('Migration Results:');
        $this->newLine();

        $this->table(
            ['Metric', 'Count'],
            [
                ['Successfully Migrated', $this->migratedCount],
                ['Skipped (Already Has Photo)', $this->skippedCount],
                ['No Source Photo Found', $this->notFoundCount],
                ['Failed', $this->failedCount],
            ]
        );

        if ($this->failedCount > 0 && ! empty($this->errors)) {
            $this->newLine();
            $this->error('Errors encountered:');

            $errorTable = array_slice($this->errors, 0, 10);
            $this->table(
                ['Service No', 'Error'],
                array_map(fn ($e) => [
                    $e['service_no'],
                    substr($e['error'], 0, 80).(strlen($e['error']) > 80 ? '...' : ''),
                ], $errorTable)
            );

            if (count($this->errors) > 10) {
                $this->warn('... and '.(count($this->errors) - 10).' more errors.');
            }
        }

        if ($this->notFoundCount > 0 && $this->output->isVerbose()) {
            $this->newLine();
            $this->warn('Staff without matching photos (first 20):');
            foreach (array_slice($this->notFoundServiceNos, 0, 20) as $sn) {
                $this->line("  - {$sn}");
            }
            if ($this->notFoundCount > 20) {
                $this->line('  ... and '.($this->notFoundCount - 20).' more.');
            }
        }

        $this->newLine();

        if ($this->option('dry-run')) {
            $this->warn('DRY RUN COMPLETE - No actual changes were made.');
        } else {
            $this->info('Migration completed!');
        }
    }
}
