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
     * Downscale and re-encode an image.
     *
     * $format 'webp' re-encodes as WebP (photos). 'original' keeps the uploaded type (JPEG stays
     * JPEG, PNG stays PNG): documents are opened by people in other tools, and some older
     * viewers can't open WebP.
     *
     * Returns null when the file should be stored as-is: unsupported type or
     * server, unreadable image, or the result is not smaller.
     *
     * @return array{contents: string, extension: string, mime: string}|null
     */
    public function optimize(UploadedFile $file, int $maxEdge, int $quality, string $format = 'webp'): ?array
    {
        if (! config('uploads.optimize_images', true)) {
            return null;
        }

        $mime = $file->getMimeType();
        $target = $format === 'original'
            ? match ($mime) {
                'image/jpeg' => 'jpeg',
                'image/png' => 'png',
                'image/webp' => 'webp',
                default => null,
            }
        : 'webp';

        if ($target === null || ($target === 'webp' && ! $this->isSupported()) || ! extension_loaded('gd')) {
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

            $quality = max(1, min(100, $quality));
            ob_start();
            $encoded = match ($target) {
                'jpeg' => imagejpeg($image, null, $quality),
                'png' => imagepng($image, null, 9),
                default => imagewebp($image, null, $quality),
            };
            $output = ob_get_clean();
        } finally {
            imagedestroy($image);
        }

        if (! $encoded || $output === '' || $output === false || strlen($output) >= strlen($contents)) {
            return null;
        }

        return match ($target) {
            'jpeg' => ['contents' => $output, 'extension' => 'jpg', 'mime' => 'image/jpeg'],
            'png' => ['contents' => $output, 'extension' => 'png', 'mime' => 'image/png'],
            default => ['contents' => $output, 'extension' => 'webp', 'mime' => 'image/webp'],
        };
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
