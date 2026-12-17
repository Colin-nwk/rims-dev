<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CopyFilesToDiskCommandTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('public_local');
        Storage::fake('cdn');
    }

    public function test_it_copies_every_file_and_keeps_the_paths(): void
    {
        Storage::disk('public_local')->put('photos/a.webp', 'photo-a');
        Storage::disk('public_local')->put('staff/documents/b.pdf', 'document-b');

        $this->artisan('files:copy-to-disk')
            ->expectsOutputToContain('Copied: 2, already there: 0, failed: 0.')
            ->assertSuccessful();

        $this->assertSame('photo-a', Storage::disk('cdn')->get('photos/a.webp'));
        $this->assertSame('document-b', Storage::disk('cdn')->get('staff/documents/b.pdf'));
    }

    public function test_running_again_skips_files_already_copied(): void
    {
        Storage::disk('public_local')->put('photos/a.webp', 'photo-a');
        Storage::disk('public_local')->put('photos/b.webp', 'photo-b');
        Storage::disk('cdn')->put('photos/a.webp', 'photo-a');

        $this->artisan('files:copy-to-disk')
            ->expectsOutputToContain('Copied: 1, already there: 1, failed: 0.')
            ->assertSuccessful();
    }

    public function test_a_file_with_a_different_size_on_the_target_is_copied_again(): void
    {
        Storage::disk('public_local')->put('photos/a.webp', 'the full photo');
        Storage::disk('cdn')->put('photos/a.webp', 'half');

        $this->artisan('files:copy-to-disk')
            ->expectsOutputToContain('Copied: 1, already there: 0, failed: 0.')
            ->assertSuccessful();

        $this->assertSame('the full photo', Storage::disk('cdn')->get('photos/a.webp'));
    }

    public function test_dry_run_copies_nothing(): void
    {
        Storage::disk('public_local')->put('photos/a.webp', 'photo-a');

        $this->artisan('files:copy-to-disk', ['--dry-run' => true])
            ->expectsOutputToContain('Would copy: 1, already there: 0, failed: 0.')
            ->assertSuccessful();

        $this->assertFalse(Storage::disk('cdn')->exists('photos/a.webp'));
    }

    public function test_prefix_limits_the_copy_to_one_folder(): void
    {
        Storage::disk('public_local')->put('photos/a.webp', 'photo-a');
        Storage::disk('public_local')->put('staff/documents/b.pdf', 'document-b');

        $this->artisan('files:copy-to-disk', ['--prefix' => 'photos'])->assertSuccessful();

        $this->assertTrue(Storage::disk('cdn')->exists('photos/a.webp'));
        $this->assertFalse(Storage::disk('cdn')->exists('staff/documents/b.pdf'));
    }

    public function test_hidden_files_are_not_copied(): void
    {
        Storage::disk('public_local')->put('.gitignore', '*');
        Storage::disk('public_local')->put('photos/a.webp', 'photo-a');

        $this->artisan('files:copy-to-disk')
            ->expectsOutputToContain('Copied: 1, already there: 0, failed: 0.')
            ->assertSuccessful();

        $this->assertFalse(Storage::disk('cdn')->exists('.gitignore'));
    }

    public function test_it_refuses_an_unknown_disk(): void
    {
        $this->artisan('files:copy-to-disk', ['--to' => 'nowhere'])
            ->expectsOutputToContain('There is no disk named "nowhere"')
            ->assertFailed();
    }

    public function test_it_refuses_to_copy_a_disk_onto_itself(): void
    {
        $this->artisan('files:copy-to-disk', ['--from' => 'cdn', '--to' => 'cdn'])
            ->expectsOutputToContain('are the same storage')
            ->assertFailed();
    }

    public function test_public_disk_uses_the_cdn_settings_when_public_disk_is_cdn(): void
    {
        $config = require config_path('filesystems.php');
        $this->assertSame('local', $config['disks']['public_local']['driver']);
        $this->assertSame('s3', $config['disks']['cdn']['driver']);
        $this->assertTrue($config['disks']['cdn']['use_path_style_endpoint']);

        putenv('PUBLIC_DISK=cdn');
        $_ENV['PUBLIC_DISK'] = $_SERVER['PUBLIC_DISK'] = 'cdn';

        try {
            $config = require config_path('filesystems.php');
            $this->assertSame($config['disks']['cdn'], $config['disks']['public']);
        } finally {
            putenv('PUBLIC_DISK');
            unset($_ENV['PUBLIC_DISK'], $_SERVER['PUBLIC_DISK']);
        }

        $config = require config_path('filesystems.php');
        $this->assertSame($config['disks']['public_local'], $config['disks']['public']);
    }
}
