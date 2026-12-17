<?php

namespace App\Support;

use App\Models\ChangeRequest;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\URL;

/**
 * Uploaded personnel files (documents and certificates) are private.
 *
 * They are opened through short-lived signed links: a signed-in user asks for a link
 * (`GET files/sign?path=...`), the server checks they may see that file, and the link it
 * returns works for a few minutes without the API token, so it can be used in <a href>
 * and <img src>. Staff photos stay public because ID-card QR codes rely on them.
 */
final class ProtectedFiles
{
    /** Minutes a signed link stays valid. */
    public const LINK_MINUTES = 30;

    /** Folders that hold private files, and the permission that lets admins see them. */
    private const PREFIX_PERMISSIONS = [
        'staff/documents/' => 'staff-document.view',
        'staff/education/' => 'staff-education.view',
        'education/' => 'staff-education.view',
    ];

    /**
     * Clean a stored path: no traversal, no leading slash, no legacy "public/" prefix.
     */
    public static function normalize(string $path): string
    {
        $path = str_replace(['..', '\\'], '', $path);
        $path = preg_replace('#/+#', '/', $path) ?? $path;
        $path = ltrim($path, '/');

        return preg_replace('#^public/#', '', $path) ?? $path;
    }

    public static function isPublic(string $path): bool
    {
        return str_starts_with($path, 'photos/');
    }

    public static function isProtected(string $path): bool
    {
        return self::permissionFor($path) !== null;
    }

    /**
     * Relative signed link (no host), so it keeps working behind proxies and on any API host.
     */
    public static function signedUrl(string $path): string
    {
        return URL::temporarySignedRoute(
            'files.show',
            now()->addMinutes(self::LINK_MINUTES),
            ['path' => $path],
            absolute: false,
        );
    }

    /**
     * May this user open the file?
     *
     * - Admin users with the view permission for that kind of file.
     * - Staff whose own document or certificate it is.
     * - Anyone who can see a change request that carries the file (approvers, the requester).
     */
    public static function canView(Authenticatable $user, string $path): bool
    {
        $permission = self::permissionFor($path);
        if ($permission === null) {
            return false;
        }

        if (! $user instanceof Staff && Gate::forUser($user)->allows($permission)) {
            return true;
        }

        if ($user instanceof Staff) {
            $owner = StaffDocument::query()->where('file_path', $path)->value('service_no')
                ?? StaffEducation::query()->where('url', $path)->value('service_no');

            if ($owner !== null && $owner === $user->service_no) {
                return true;
            }
        }

        return self::isInVisibleChangeRequest($user, $path);
    }

    private static function permissionFor(string $path): ?string
    {
        foreach (self::PREFIX_PERMISSIONS as $prefix => $permission) {
            if (str_starts_with($path, $prefix)) {
                return $permission;
            }
        }

        return null;
    }

    /**
     * Pending uploads only exist inside change request data until approval.
     * The JSON stores escaped slashes, so match on the file name and confirm in PHP.
     */
    private static function isInVisibleChangeRequest(Authenticatable $user, string $path): bool
    {
        $fileName = addcslashes(basename($path), '%_\\');

        return ChangeRequest::visibleTo($user)
            ->where('data', 'like', '%'.$fileName.'%')
            ->limit(20)
            ->get(['id', 'data'])
            ->contains(fn (ChangeRequest $request) => self::containsPath($request->data, $path));
    }

    private static function containsPath(mixed $value, string $path): bool
    {
        if (is_string($value)) {
            return self::normalize($value) === $path;
        }

        if (is_array($value)) {
            foreach ($value as $item) {
                if (self::containsPath($item, $path)) {
                    return true;
                }
            }
        }

        return false;
    }
}
