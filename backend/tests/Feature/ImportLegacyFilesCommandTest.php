<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\StaffEducation;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ImportLegacyFilesCommandTest extends TestCase
{
    use RefreshDatabase;

    protected string $source;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('public');

        $this->source = storage_path('framework/testing/legacy-'.uniqid());
        File::ensureDirectoryExists($this->source.'/public/images/profile_img');
        File::ensureDirectoryExists($this->source.'/public/uploaded_documents');
        File::put($this->source.'/public/images/profile_img/869170042.jpeg', 'photo-1143');
        File::put($this->source.'/public/images/profile_img/1865.jpg', 'photo-1865');
        File::put($this->source.'/public/uploaded_documents/163635087.pdf', 'certificate-pdf');
        File::put($this->source.'/secret.txt', 'outside');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->source);

        parent::tearDown();
    }

    public function test_it_copies_photos_and_points_staff_at_the_new_path(): void
    {
        $a = Staff::factory()->create(['service_no' => '1143', 'photo' => 'public/images/profile_img/869170042.jpeg']);
        $b = Staff::factory()->create(['service_no' => '1865', 'photo' => 'https://rims.corrections.gov.ng/public/images/profile_img/1865.jpg']);

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'photos'])
            ->expectsOutputToContain('Copied: 2, not found: 0, failed: 0.')
            ->assertSuccessful();

        $a->refresh();
        $b->refresh();
        $this->assertMatchesRegularExpression('#^photos/1143_photo_[a-z0-9]{8}\.jpeg$#', $a->getRawOriginal('photo'));
        $this->assertSame('photo-1143', Storage::disk('public')->get($a->getRawOriginal('photo')));
        $this->assertSame('photo-1865', Storage::disk('public')->get($b->getRawOriginal('photo')));
    }

    public function test_it_finds_a_bare_file_name_in_the_old_document_folder(): void
    {
        Staff::factory()->create(['service_no' => '2015']);
        $education = StaffEducation::factory()->create(['service_no' => '2015', 'url' => '163635087.pdf']);

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'education'])
            ->expectsOutputToContain('Copied: 1, not found: 0, failed: 0.')
            ->assertSuccessful();

        $url = $education->fresh()->getRawOriginal('url');
        $this->assertStringStartsWith('education/2015_certificate_', $url);
        $this->assertSame('certificate-pdf', Storage::disk('public')->get($url));
    }

    public function test_running_again_skips_rows_already_imported(): void
    {
        Staff::factory()->create(['service_no' => '1143', 'photo' => 'public/images/profile_img/869170042.jpeg']);

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'photos'])->assertSuccessful();

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'photos'])
            ->expectsOutputToContain('Copied: 0, not found: 0, failed: 0.')
            ->assertSuccessful();

        $this->assertCount(1, Storage::disk('public')->allFiles('photos'));
    }

    public function test_dry_run_changes_nothing(): void
    {
        $staff = Staff::factory()->create(['service_no' => '1143', 'photo' => 'public/images/profile_img/869170042.jpeg']);

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'photos', '--dry-run' => true])
            ->expectsOutputToContain('Would copy: 1, not found: 0, failed: 0.')
            ->assertSuccessful();

        $this->assertSame('public/images/profile_img/869170042.jpeg', $staff->fresh()->getRawOriginal('photo'));
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_missing_files_are_reported_and_cleared_only_when_asked(): void
    {
        $staff = Staff::factory()->create(['service_no' => '9999', 'photo' => 'public/images/profile_img/gone.jpg']);

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'photos'])
            ->expectsOutputToContain('not found: 9999: public/images/profile_img/gone.jpg')
            ->assertSuccessful();
        $this->assertSame('public/images/profile_img/gone.jpg', $staff->fresh()->getRawOriginal('photo'));

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source, '--only' => 'photos', '--clear-missing' => true])
            ->assertSuccessful();
        $this->assertNull($staff->fresh()->getRawOriginal('photo'));
    }

    public function test_paths_outside_the_source_folder_are_refused(): void
    {
        $staff = Staff::factory()->create(['service_no' => '1143', 'photo' => '../secret.txt']);
        Staff::factory()->create(['service_no' => '1144', 'photo' => '/etc/passwd']);

        $this->artisan('rims:import-legacy-files', ['--source' => $this->source.'/public', '--only' => 'photos'])
            ->expectsOutputToContain('Copied: 0, not found: 2, failed: 0.')
            ->assertSuccessful();

        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->assertStringContainsString('secret.txt', $staff->fresh()->getRawOriginal('photo'));
    }

    public function test_it_requires_an_existing_source_folder(): void
    {
        $this->artisan('rims:import-legacy-files', ['--source' => $this->source.'/nope'])->assertFailed();
        $this->artisan('rims:import-legacy-files')->assertFailed();
    }
}
