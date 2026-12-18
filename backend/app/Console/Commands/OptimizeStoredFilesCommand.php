<?php

namespace App\Console\Commands;

use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use App\Services\ImageOptimizer;
use Illuminate\Console\Command;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class OptimizeStoredFilesCommand extends Command
{
    protected $signature = 'app:optimize-stored-files
                            {--dry-run : Report savings without writing anything}
                            {--disk=public : Storage disk holding the files}
                            {--limit=0 : Max records to process per table (0 = all)}
                            {--delete-originals : Delete the original file after its DB record is updated}';

    protected $description = 'Convert already-stored JPEG/PNG images to optimized WebP and update their database paths';

    public function handle(ImageOptimizer $optimizer): int
    {
        if (! $optimizer->isSupported()) {
            $this->error('GD with WebP support is not available on this server.');

            return self::FAILURE;
        }

        $disk = Storage::disk($this->option('disk'));
        $dryRun = (bool) $this->option('dry-run');
        $saved = 0;
        $converted = 0;

        $targets = [
            [Staff::class, 'photo', 'photo', null],
            [StaffDocument::class, 'file_path', 'document', ['file_size', 'mime_type']],
            [StaffEducation::class, 'url', 'document', null],
        ];

        foreach ($targets as [$model, $column, $profileName, $metaColumns]) {
            $query = $model::query()
                ->whereNotNull($column)
                ->where(fn ($q) => $q->where($column, 'like', '%.jpg')
                    ->orWhere($column, 'like', '%.jpeg')
                    ->orWhere($column, 'like', '%.png'));

            if ((int) $this->option('limit') > 0) {
                $query->limit((int) $this->option('limit'));
            }

            $profile = config("uploads.profiles.{$profileName}");
            $this->info("Processing {$model}.{$column}");

            $query->each(function ($record) use ($disk, $column, $profile, $metaColumns, $optimizer, $dryRun, &$saved, &$converted) {
                $oldPath = $record->{$column};

                if (! $disk->exists($oldPath)) {
                    return;
                }

                $tmp = tempnam(sys_get_temp_dir(), 'opt');
                file_put_contents($tmp, $disk->get($oldPath));
                $upload = new UploadedFile($tmp, basename($oldPath), mime_content_type($tmp) ?: null, null, true);

                $result = $optimizer->optimize($upload, $profile['max_edge'], $profile['quality'], $profile['format'] ?? 'webp');
                $originalSize = filesize($tmp);
                @unlink($tmp);

                if (! $result) {
                    return;
                }

                $newPath = preg_replace('/\.[^.\/]+$/', '', $oldPath).'.'.$result['extension'];
                $saved += $originalSize - strlen($result['contents']);
                $converted++;

                if ($dryRun) {
                    return;
                }

                $disk->put($newPath, $result['contents']);

                $update = [$column => $newPath];
                if ($metaColumns) {
                    $update['file_size'] = strlen($result['contents']);
                    $update['mime_type'] = $result['mime'];
                }

                $record->timestamps = false;
                $record->forceFill($update)->saveQuietly();

                if ($this->option('delete-originals') && $oldPath !== $newPath) {
                    $disk->delete($oldPath);
                }
            });
        }

        $this->info(sprintf(
            '%s %d file(s); saved %.1f MB%s',
            $dryRun ? 'Would convert' : 'Converted',
            $converted,
            $saved / 1048576,
            $dryRun ? ' (dry run)' : ''
        ));

        return self::SUCCESS;
    }
}
