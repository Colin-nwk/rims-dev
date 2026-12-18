<?php

namespace App\Traits;

use App\Services\ImageOptimizer;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

trait FileUploadTrait
{
    /** Size in bytes of the file the last uploadFile() call stored, so callers need not ask the disk. */
    protected ?int $lastStoredSize = null;

    /**
     * Upload File with security validations
     *
     * @return string|false
     */
    public function uploadFile(UploadedFile $file, string $directory = 'uploads', string $disk = 'public', ?string $filename = null)
    {
        $this->lastStoredSize = null;

        try {
            // Validate file type
            if (! $this->isValidFileType($file)) {
                throw new \Exception('Invalid file type');
            }

            // Validate file size
            if (! $this->isValidFileSize($file)) {
                throw new \Exception('File size exceeds limit');
            }

            // Validate file content (basic check)
            if (! $this->isValidFileContent($file)) {
                throw new \Exception('File content validation failed');
            }

            $baseName = $filename ? $this->sanitizeFilename($filename) : Str::random(40);

            $profile = config($directory === 'photos' ? 'uploads.profiles.photo' : 'uploads.profiles.document');
            $optimized = app(ImageOptimizer::class)->optimize($file, $profile['max_edge'], $profile['quality'], $profile['format'] ?? 'webp');

            if ($optimized) {
                $path = "{$directory}/{$baseName}.{$optimized['extension']}";

                if (! Storage::disk($disk)->put($path, $optimized['contents'])) {
                    throw new \Exception('Failed to write optimized file to storage');
                }
                $this->lastStoredSize = strlen($optimized['contents']);

                return $path;
            }

            $path = $file->storeAs($directory, $baseName.'.'.$file->getClientOriginalExtension(), $disk);
            $this->lastStoredSize = $path === false ? null : (int) $file->getSize();

            // Return public URL or relative path depending on requirement.
            // For now, storing storage path. URL generation can happen in accessor.
            return $path;
        } catch (\Exception $e) {
            \Log::error('File upload error: '.$e->getMessage());

            return false;
        }
    }

    /**
     * Store an upload on the public disk and describe it, or throw a message the user can read.
     *
     * A random suffix keeps two uploads in the same second from overwriting each other.
     *
     * @return array{path: string, size: int, mime_type: string}
     *
     * @throws \Exception when the file could not be stored
     */
    protected function storeUploadOrFail(UploadedFile $file, string $directory, string $baseName): array
    {
        $path = $this->uploadFile($file, $directory, 'public', $baseName.'_'.Str::lower(Str::random(6)));

        if ($path === false) {
            throw new \Exception('We could not store the file. Please check it is a PDF, JPG or PNG within the size limit and try again.');
        }

        $mimeType = match (strtolower(pathinfo($path, PATHINFO_EXTENSION))) {
            'webp' => 'image/webp',
            'pdf' => 'application/pdf',
            'jpg', 'jpeg' => 'image/jpeg',
            'png' => 'image/png',
            default => $file->getMimeType() ?? 'application/octet-stream',
        };

        return [
            'path' => $path,
            // Known from the upload: asking the CDN for it costs a second round trip.
            'size' => $this->lastStoredSize ?? (int) Storage::disk('public')->size($path),
            'mime_type' => $mimeType,
        ];
    }

    /**
     * Remove a file stored for a request that then failed, so it is not left behind.
     */
    protected function discardStoredUpload(?string $path): void
    {
        if (! $path) {
            return;
        }

        try {
            Storage::disk('public')->delete($path);
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /**
     * Validate file type against allowed extensions
     */
    private function isValidFileType(UploadedFile $file): bool
    {
        $allowedExtensions = [
            // Images
            'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp',
            // Documents
            'pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt', 'rtf',
            // Others as needed
        ];

        $extension = strtolower($file->getClientOriginalExtension());

        return in_array($extension, $allowedExtensions);
    }

    /**
     * Validate file size (default 10MB)
     */
    private function isValidFileSize(UploadedFile $file, int $maxSize = 10485760): bool
    {
        return $file->getSize() <= $maxSize;
    }

    /**
     * Basic file content validation
     */
    private function isValidFileContent(UploadedFile $file): bool
    {
        // Get the mime type of the uploaded file
        $mimeType = $file->getMimeType();

        // Define allowed mime types
        $allowedMimes = [
            // Images
            'image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/webp',
            // Documents
            'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/plain', 'application/rtf',
        ];

        return in_array($mimeType, $allowedMimes);
    }

    /**
     * Sanitize filename to prevent path traversal
     */
    private function sanitizeFilename(string $filename): string
    {
        // Remove any path traversal attempts
        $filename = str_replace(['../', './', '..\\', '.\\'], '', $filename);
        // Remove any non-alphanumeric characters except hyphens and underscores
        $filename = preg_replace('/[^a-zA-Z0-9_-]/', '_', $filename);

        return $filename;
    }

    /**
     * Delete File
     *
     * @return bool
     */
    public function deleteFile(string $path, string $disk = 'public')
    {
        if (Storage::disk($disk)->exists($path)) {
            return Storage::disk($disk)->delete($path);
        }

        return false;
    }
}
