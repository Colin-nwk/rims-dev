<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;

class ImageOptimizer
{
    private const SUPPORTED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

    private const MAX_PIXELS = 60_000_000;

    /**
     * Whether the GD extension can encode WebP on this server.
     */
    public function isSupported(): bool
    {
        return extension_loaded('gd')
            && function_exists('imagewebp')
            && (gd_info()['WebP Support'] ?? false);
    }

    /**
     * Downscale and re-encode an image as WebP.
     *
     * Returns null when the file should be stored as-is: unsupported type or
     * server, unreadable image, or the WebP result is not smaller.
     *
     * @return array{contents: string, extension: string, mime: string}|null
     */
    public function optimize(UploadedFile $file, int $maxEdge, int $quality): ?array
    {
        if (! config('uploads.optimize_images', true) || ! $this->isSupported()) {
            return null;
        }

        if (! in_array($file->getMimeType(), self::SUPPORTED_MIMES, true)) {
            return null;
        }

        $path = $file->getRealPath();
        $info = $path ? @getimagesize($path) : false;

        if (! $info || $info[0] * $info[1] > self::MAX_PIXELS) {
            return null;
        }

        $contents = @file_get_contents($path);
        $image = $contents === false ? false : @imagecreatefromstring($contents);

        if (! $image) {
            return null;
        }

        try {
            $image = $this->applyOrientation($image, $file->getMimeType(), $path);
            $image = $this->downscale($image, $maxEdge);

            imagepalettetotruecolor($image);
            imagealphablending($image, false);
            imagesavealpha($image, true);

            ob_start();
            $encoded = imagewebp($image, null, max(1, min(100, $quality)));
            $webp = ob_get_clean();
        } finally {
            imagedestroy($image);
        }

        if (! $encoded || $webp === '' || $webp === false || strlen($webp) >= strlen($contents)) {
            return null;
        }

        return ['contents' => $webp, 'extension' => 'webp', 'mime' => 'image/webp'];
    }

    /**
     * Rotate the image according to the JPEG EXIF orientation, since GD drops EXIF data on re-encode.
     */
    private function applyOrientation(\GdImage $image, ?string $mime, string $path): \GdImage
    {
        if ($mime !== 'image/jpeg' || ! function_exists('exif_read_data')) {
            return $image;
        }

        $orientation = @exif_read_data($path)['Orientation'] ?? 1;
        $angle = match ($orientation) {
            3 => 180,
            6 => -90,
            8 => 90,
            default => 0,
        };

        if ($angle === 0) {
            return $image;
        }

        $rotated = imagerotate($image, $angle, 0);

        if ($rotated === false) {
            return $image;
        }

        imagedestroy($image);

        return $rotated;
    }

    private function downscale(\GdImage $image, int $maxEdge): \GdImage
    {
        $width = imagesx($image);
        $height = imagesy($image);

        if (max($width, $height) <= $maxEdge) {
            return $image;
        }

        $scaled = $width >= $height
            ? imagescale($image, $maxEdge, -1, IMG_BICUBIC)
            : imagescale($image, (int) round($width * $maxEdge / $height), $maxEdge, IMG_BICUBIC);

        if ($scaled === false) {
            return $image;
        }

        imagedestroy($image);

        return $scaled;
    }
}
