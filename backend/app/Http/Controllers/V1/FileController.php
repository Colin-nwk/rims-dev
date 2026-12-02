<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Support\ProtectedFiles;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Serves uploaded files. Documents and certificates need a signed link (see ProtectedFiles).
 */
class FileController extends Controller
{
    use ApiResponseTrait;

    /**
     * Signed link for one stored file, if the signed-in user may see it.
     */
    public function sign(Request $request): JsonResponse
    {
        $request->validate(['path' => ['required', 'string', 'max:500']]);

        $path = ProtectedFiles::normalize((string) $request->query('path'));

        if (! ProtectedFiles::isProtected($path)) {
            return $this->errorResponse('This file cannot be opened here.', 404);
        }

        if (! ProtectedFiles::canView($request->user(), $path)) {
            return $this->errorResponse('You do not have access to this file.', 403);
        }

        if (! Storage::disk('public')->exists($path)) {
            return $this->errorResponse('The file could not be found. It may have been removed.', 404);
        }

        return $this->successResponse([
            'url' => ProtectedFiles::signedUrl($path),
            'expires_in' => ProtectedFiles::LINK_MINUTES * 60,
        ]);
    }

    /**
     * Stream a stored file. Private files need a valid, unexpired signed link.
     */
    public function show(Request $request, string $path): StreamedResponse
    {
        $path = ProtectedFiles::normalize($path);
        $isPublic = ProtectedFiles::isPublic($path);

        if (! $isPublic && ! ProtectedFiles::isProtected($path)) {
            abort(404, 'File not found');
        }

        if (! $isPublic && ! $request->hasValidRelativeSignature()) {
            abort(403, 'This file link has expired or is not valid. Open the file again from the page.');
        }

        $disk = Storage::disk('public');
        if (! $disk->exists($path)) {
            abort(404, 'File not found');
        }

        return $disk->response($path, basename($path), [
            'Cache-Control' => $isPublic ? 'public, max-age=31536000' : 'private, max-age='.(ProtectedFiles::LINK_MINUTES * 60),
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
