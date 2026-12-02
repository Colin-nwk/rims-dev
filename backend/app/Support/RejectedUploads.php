<?php

namespace App\Support;

use App\Models\ChangeRequest;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use Illuminate\Support\Facades\Storage;

/**
 * Files uploaded with a change request are stored before approval. When the request is
 * rejected nothing will ever use them, so they are deleted, unless a record or another
 * change request still points at the same file.
 */
final class RejectedUploads
{
    /** Folders that hold files uploaded through change requests. */
    private const UPLOAD_FOLDERS = ['staff/documents/', 'staff/education/', 'education/', 'photos/'];

    public static function discard(ChangeRequest $request): void
    {
        foreach (self::uploadedPaths($request->data ?? []) as $path) {
            if (self::isStillUsed($path, $request->id)) {
                continue;
            }

            try {
                Storage::disk('public')->delete($path);
            } catch (\Throwable $e) {
                report($e);
            }
        }
    }

    /**
     * Stored upload paths found anywhere in the request data.
     *
     * @return list<string>
     */
    public static function uploadedPaths(mixed $data): array
    {
        $paths = [];

        array_walk_recursive($data, function (mixed $value) use (&$paths): void {
            if (! is_string($value)) {
                return;
            }

            $path = ProtectedFiles::normalize($value);
            foreach (self::UPLOAD_FOLDERS as $folder) {
                if (str_starts_with($path, $folder) && strlen($path) > strlen($folder)) {
                    $paths[] = $path;

                    return;
                }
            }
        });

        return array_values(array_unique($paths));
    }

    private static function isStillUsed(string $path, int $requestId): bool
    {
        if (StaffDocument::query()->where('file_path', $path)->exists()
            || StaffEducation::query()->where('url', $path)->exists()
            || Staff::query()->where('photo', $path)->exists()) {
            return true;
        }

        $fileName = addcslashes(basename($path), '%_\\');

        return ChangeRequest::query()
            ->whereKeyNot($requestId)
            ->where('status', '!=', 'REJECTED')
            ->where('data', 'like', '%'.$fileName.'%')
            ->get(['id', 'data'])
            ->contains(fn (ChangeRequest $other) => in_array($path, self::uploadedPaths($other->data ?? []), true));
    }
}
