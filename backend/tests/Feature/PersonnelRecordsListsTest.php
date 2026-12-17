<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use App\Models\StaffPosting;
use App\Models\User;
use App\Traits\FileUploadTrait;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Staff Postings, Personnel Documents and Qualifications: file access, list speed and validation.
 */
class PersonnelRecordsListsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    /**
     * Qualification owned by a real staff member (the factory does not set one).
     *
     * @param  array<string, mixed>  $attributes
     */
    private function education(array $attributes = []): StaffEducation
    {
        return StaffEducation::factory()->create([
            'service_no' => Staff::factory()->create()->service_no,
            ...$attributes,
        ]);
    }

    /**
     * Postings linked to real staff by service number.
     *
     * @param  array<string, mixed>  $attributes
     * @return \Illuminate\Support\Collection<int, StaffPosting>
     */
    private function postings(int $count, array $attributes = []): \Illuminate\Support\Collection
    {
        return collect(range(1, $count))->map(fn () => StaffPosting::factory()->create([
            'service_no' => Staff::factory()->create()->service_no,
            ...$attributes,
        ]));
    }

    private function signedLinkFor(string $path): string
    {
        return $this->getJson('/api/v1/file-links?path='.urlencode($path))
            ->assertOk()
            ->json('data.url');
    }

    // ---- File access -------------------------------------------------------------------

    public function test_private_files_cannot_be_opened_without_a_signed_link(): void
    {
        Storage::disk('public')->put('staff/documents/secret.pdf', '%PDF-1.4 test');
        Storage::disk('public')->put('staff/education/cert.pdf', '%PDF-1.4 test');

        $this->get('/api/v1/files/staff/documents/secret.pdf')->assertForbidden();
        $this->get('/api/v1/files/staff/education/cert.pdf')->assertForbidden();
        $this->get('/api/v1/files/somewhere/else.pdf')->assertNotFound();
    }

    public function test_admin_with_view_permission_gets_a_working_signed_link(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-document.view', fn () => true);

        $document = StaffDocument::factory()->create(['file_path' => 'staff/documents/a.pdf']);
        Storage::disk('public')->put($document->file_path, '%PDF-1.4 test');

        $url = $this->signedLinkFor($document->file_path);
        $this->assertStringStartsWith('/api/v1/files/staff/documents/a.pdf?', $url);

        $response = $this->get($url)->assertOk();
        $this->assertStringContainsString('private', (string) $response->headers->get('Cache-Control'));

        // A tampered link is refused
        $this->get(str_replace('a.pdf', 'b.pdf', $url))->assertForbidden();
    }

    public function test_admin_without_permission_cannot_get_a_link(): void
    {
        $this->actingAs(User::factory()->create());
        $document = StaffDocument::factory()->create(['file_path' => 'staff/documents/a.pdf']);
        Storage::disk('public')->put($document->file_path, 'x');

        $this->getJson('/api/v1/file-links?path='.urlencode($document->file_path))->assertForbidden();
    }

    public function test_staff_can_link_their_own_certificate_but_not_someone_elses(): void
    {
        $owner = Staff::factory()->create();
        $other = Staff::factory()->create();
        $education = $this->education(['service_no' => $owner->service_no, 'url' => 'staff/education/mine.pdf']);
        Storage::disk('public')->put($education->url, 'x');

        $this->actingAs($owner, 'sanctum');
        $this->get($this->signedLinkFor($education->url))->assertOk();

        $this->actingAs($other, 'sanctum');
        $this->getJson('/api/v1/file-links?path='.urlencode($education->url))->assertForbidden();
    }

    public function test_link_for_a_missing_file_is_not_found(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-education.view', fn () => true);

        $this->getJson('/api/v1/file-links?path=staff/education/gone.pdf')->assertNotFound();
        $this->getJson('/api/v1/file-links')->assertUnprocessable();
    }

    public function test_images_stored_as_webp_are_served_with_an_image_type(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-education.view', fn () => true);
        $education = $this->education(['url' => 'staff/education/scan.webp']);
        Storage::disk('public')->put($education->url, 'RIFF....WEBP');

        $this->get($this->signedLinkFor($education->url))
            ->assertOk()
            ->assertHeader('Content-Type', 'image/webp');
    }

    // ---- Uploads ------------------------------------------------------------------------

    public function test_a_file_that_cannot_be_stored_raises_a_readable_error(): void
    {
        $uploader = new class
        {
            use FileUploadTrait;

            public function uploadFile(UploadedFile $file, string $directory = 'uploads', string $disk = 'public', ?string $filename = null)
            {
                return false;
            }

            public function store(UploadedFile $file): array
            {
                return $this->storeUploadOrFail($file, 'staff/documents', 'base');
            }
        };

        $this->expectExceptionMessage('We could not store the file');
        $uploader->store(UploadedFile::fake()->create('a.pdf', 10, 'application/pdf'));
    }

    public function test_two_uploads_in_the_same_second_get_different_names(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-document.create', fn () => true);
        $staff = Staff::factory()->create();

        foreach ([1, 2] as $attempt) {
            $this->postJson('/api/v1/staff-documents', [
                'service_no' => $staff->service_no,
                'document_type' => 'service_file',
                'document_name' => "Service file {$attempt}",
                'file' => UploadedFile::fake()->create('file.pdf', 20, 'application/pdf'),
            ])->assertCreated();
        }

        $this->assertCount(2, Storage::disk('public')->files('staff/documents'));
    }

    // ---- Lists --------------------------------------------------------------------------

    public function test_posting_list_rows_are_light_and_query_count_does_not_grow_with_rows(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-posting.view', fn () => true);

        $this->postings(2);
        $this->getJson('/api/v1/staff-postings')->assertOk();
        DB::enableQueryLog();
        $this->getJson('/api/v1/staff-postings')->assertOk();
        $fewRowsQueries = count(DB::getQueryLog());

        $this->postings(8);
        DB::flushQueryLog();
        $row = $this->getJson('/api/v1/staff-postings')->assertOk()->json('data.data.0');
        $manyRowsQueries = count(DB::getQueryLog());

        $this->assertSame($fewRowsQueries, $manyRowsQueries);
        $this->assertArrayHasKey('present_rank_name', $row['staff']);
        $this->assertArrayNotHasKey('creator', $row);
        foreach (['email', 'phone_number', 'dob', 'ippis', 'retirement_date_formatted', 'initial_rank_name'] as $hidden) {
            $this->assertArrayNotHasKey($hidden, $row['staff']);
        }
    }

    public function test_bad_sort_and_huge_page_size_do_not_break_lists(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-posting.view', fn () => true);
        Gate::define('staff-document.view', fn () => true);
        Gate::define('staff-education.view', fn () => true);

        $this->getJson('/api/v1/staff-postings?sort=nope;drop&sort_dir=sideways&per_page=100000')
            ->assertOk()
            ->assertJsonPath('data.per_page', 500);
        $this->getJson('/api/v1/staff-documents?sort=password&per_page=100000')
            ->assertOk()
            ->assertJsonPath('data.per_page', 500);
        $this->getJson('/api/v1/staff-education?sort_by=password&sort_direction=up&per_page=100000')
            ->assertOk()
            ->assertJsonPath('data.per_page', 500);
    }

    public function test_search_treats_percent_and_underscore_literally(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-education.view', fn () => true);
        $this->education(['institution' => 'Plain University']);

        $this->getJson('/api/v1/staff-education?search=%25')->assertOk()->assertJsonPath('data.total', 0);
        $this->getJson('/api/v1/staff-education?search=Plain')->assertOk()->assertJsonPath('data.total', 1);
    }

    public function test_document_counts_come_back_with_the_list(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-document.view', fn () => true);

        StaffDocument::factory()->count(2)->create(['verification_status' => 'pending']);
        StaffDocument::factory()->verified()->create();

        $this->getJson('/api/v1/staff-documents?with_counts=1&verification_status=pending')
            ->assertOk()
            ->assertJsonPath('data.total', 2)
            ->assertJsonPath('data.status_counts', ['pending' => 2, 'verified' => 1, 'rejected' => 0, 'all' => 3]);
    }

    public function test_qualification_stats_are_correct(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-education.view', fn () => true);
        $this->education(['url' => 'staff/education/a.pdf']);
        $this->education(['url' => null]);
        $this->education(['url' => '']);

        $this->getJson('/api/v1/staff-education')
            ->assertOk()
            ->assertJsonPath('data.stats', ['with_certificate' => 1, 'without_certificate' => 2]);
    }

    // ---- Rejected uploads -----------------------------------------------------------------

    public function test_rejecting_a_request_deletes_the_file_it_uploaded(): void
    {
        $requestWithFile = \App\Models\ChangeRequest::factory()->create([
            'model_type' => StaffDocument::class,
            'data' => ['document_name' => 'Scan', 'file_path' => 'staff/documents/new_upload.pdf'],
        ]);
        Storage::disk('public')->put('staff/documents/new_upload.pdf', 'x');

        app(\App\Services\ChangeRequestService::class)->reject($requestWithFile->id, User::factory()->create(), 'Blurry scan');

        Storage::disk('public')->assertMissing('staff/documents/new_upload.pdf');
        $this->assertSame('REJECTED', $requestWithFile->fresh()->status);
    }

    public function test_rejecting_keeps_files_that_are_still_in_use(): void
    {
        $document = StaffDocument::factory()->create(['file_path' => 'staff/documents/current.pdf']);
        Storage::disk('public')->put('staff/documents/current.pdf', 'x');
        Storage::disk('public')->put('staff/documents/shared.pdf', 'x');

        \App\Models\ChangeRequest::factory()->create([
            'model_type' => StaffDocument::class,
            'data' => ['file_path' => 'staff/documents/shared.pdf'],
        ]);
        $rejected = \App\Models\ChangeRequest::factory()->create([
            'model_type' => StaffDocument::class,
            'model_id' => $document->id,
            'type' => 'UPDATE',
            'data' => ['file_path' => 'staff/documents/shared.pdf', 'old' => ['file_path' => $document->file_path]],
        ]);

        app(\App\Services\ChangeRequestService::class)->reject($rejected->id, User::factory()->create(), 'No');

        Storage::disk('public')->assertExists('staff/documents/current.pdf');
        Storage::disk('public')->assertExists('staff/documents/shared.pdf');
    }

    // ---- Validation -----------------------------------------------------------------------

    public function test_completing_a_posting_validates_instead_of_failing(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-posting.edit', fn () => true);

        $posting = $this->postings(1, ['status' => 'active', 'start_date' => '2025-01-10'])->first();

        $this->postJson("/api/v1/staff-postings/{$posting->id}/complete", ['end_date' => 'not-a-date'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');

        $this->postJson("/api/v1/staff-postings/{$posting->id}/complete", ['end_date' => '2025-01-01'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');

        $completed = $this->postings(1, ['status' => 'completed'])->first();
        $this->postJson("/api/v1/staff-postings/{$completed->id}/complete", [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('status');
    }

    public function test_editing_only_one_date_is_checked_against_the_stored_date(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-education.edit', fn () => true);
        Gate::define('staff-posting.edit', fn () => true);

        $education = $this->education(['start_date' => '2020-01-01', 'end_date' => '2022-01-01']);
        $this->putJson("/api/v1/staff-education/{$education->id}", ['end_date' => '2019-01-01'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');
        $this->putJson("/api/v1/staff-education/{$education->id}", ['start_date' => '2023-01-01'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('start_date');

        $posting = $this->postings(1, ['start_date' => '2025-03-01'])->first();
        $this->putJson("/api/v1/staff-postings/{$posting->id}", ['end_date' => '2025-02-01'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');
    }

    public function test_future_qualification_start_date_is_rejected(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff-education.create', fn () => true);
        $staff = Staff::factory()->create();

        $this->postJson('/api/v1/staff-education', [
            'service_no' => $staff->service_no,
            'institution' => 'Future University',
            'type' => 'BSc',
            'start_date' => now()->addYear()->toDateString(),
        ])->assertUnprocessable()->assertJsonValidationErrors('start_date');
    }
}
