<?php

$r2Disk = [
    'driver' => 's3',
    'key' => env('R2_ACCESS_KEY_ID'),
    'secret' => env('R2_SECRET_ACCESS_KEY'),
    'region' => 'auto',
    'bucket' => env('R2_BUCKET'),
    'endpoint' => env('R2_ENDPOINT'), // https://<account_id>.r2.cloudflarestorage.com
    'url' => env('R2_URL'),
    'use_path_style_endpoint' => true,
    'throw' => false,
    'report' => false,
];

$cdnDisk = [
    'driver' => 's3',
    'key' => env('CDN_ACCESS_KEY_ID'),
    'secret' => env('CDN_SECRET_ACCESS_KEY'),
    'region' => env('CDN_REGION', 'us-east-1'),
    'bucket' => env('CDN_BUCKET'),
    'endpoint' => env('CDN_ENDPOINT'), // https://s3.<domain> (ncos-cdn, self-hosted SeaweedFS)
    'url' => env('CDN_URL'),
    'use_path_style_endpoint' => true,
    'throw' => false,
    'report' => false,
];

$localPublicDisk = [
    'driver' => 'local',
    'root' => storage_path('app/public'),
    'url' => env('APP_URL').'/storage',
    'visibility' => 'public',
    'throw' => false,
    'report' => false,
];

return [

    /*
    |--------------------------------------------------------------------------
    | Default Filesystem Disk
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default filesystem disk that should be used
    | by the framework. The "local" disk, as well as a variety of cloud
    | based disks are available to your application for file storage.
    |
    */

    'default' => env('FILESYSTEM_DISK', 'local'),

    /*
    |--------------------------------------------------------------------------
    | Filesystem Disks
    |--------------------------------------------------------------------------
    |
    | Below you may configure as many filesystem disks as necessary, and you
    | may even configure multiple disks for the same driver. Examples for
    | most supported storage drivers are configured here for reference.
    |
    | Supported drivers: "local", "ftp", "sftp", "s3"
    |
    */

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => true,
            'throw' => false,
            'report' => false,
        ],

        // Cloudflare R2 (S3-compatible). Used by the "public" disk when PUBLIC_DISK=r2.
        'r2' => $r2Disk,

        // ncos-cdn: the Corrections self-hosted file store. Used by the "public" disk when PUBLIC_DISK=cdn.
        'cdn' => $cdnDisk,

        // Always the local storage/app/public folder, whatever PUBLIC_DISK says.
        // Used to copy existing files to the CDN (php artisan files:copy-to-disk).
        'public_local' => $localPublicDisk,

        // All app code reads/writes photos and documents through the "public" disk.
        // PUBLIC_DISK=local (default), cdn (ncos-cdn) or r2 (Cloudflare R2).
        'public' => match (env('PUBLIC_DISK', 'local')) {
            'cdn' => $cdnDisk,
            'r2' => $r2Disk,
            default => $localPublicDisk,
        },

        's3' => [
            'driver' => 's3',
            'key' => env('AWS_ACCESS_KEY_ID'),
            'secret' => env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('AWS_DEFAULT_REGION'),
            'bucket' => env('AWS_BUCKET'),
            'url' => env('AWS_URL'),
            'endpoint' => env('AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => false,
            'report' => false,
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Symbolic Links
    |--------------------------------------------------------------------------
    |
    | Here you may configure the symbolic links that will be created when the
    | `storage:link` Artisan command is executed. The array keys should be
    | the locations of the links and the values should be their targets.
    |
    */

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
