<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Image optimization
    |--------------------------------------------------------------------------
    |
    | Uploaded JPEG/PNG/WebP images are downscaled before they are stored. Photos
    | are re-encoded as WebP; documents keep their own type. If the result is
    | not smaller than the original, the original file is stored untouched.
    |
    */

    'optimize_images' => env('UPLOAD_OPTIMIZE_IMAGES', true),

    'profiles' => [
        'photo' => [
            'max_edge' => 800,
            'quality' => 80,
            'format' => 'webp',
        ],
        'document' => [
            'max_edge' => 2000,
            'quality' => 82,
            // Documents keep their type (JPEG/PNG) so they open in any viewer.
            'format' => 'original',
        ],
    ],

];
