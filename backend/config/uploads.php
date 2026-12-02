<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Image optimization
    |--------------------------------------------------------------------------
    |
    | Uploaded JPEG/PNG/WebP images are downscaled and re-encoded as WebP before
    | they are stored. If GD has no WebP support, or the result is not smaller
    | than the original, the original file is stored untouched.
    |
    */

    'optimize_images' => env('UPLOAD_OPTIMIZE_IMAGES', true),

    'profiles' => [
        'photo' => [
            'max_edge' => 800,
            'quality' => 80,
        ],
        'document' => [
            'max_edge' => 2000,
            'quality' => 82,
        ],
    ],

];
