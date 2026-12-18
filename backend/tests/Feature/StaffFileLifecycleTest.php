<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffEducation;
use App\Models\User;
use App\Services\StaffService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class StaffFileLifecycleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    public function test_deleting_staff_removes_photo_documents_and_certificates(): void
    {
        $disk = Storage::disk('public');
        $staff = Staff::factory()->create(['service_no' => 'DEL001', 'photo' => 'photos/DEL001.webp']);
        StaffDocument::factory()->create(['service_no' => 'DEL001', 'file_path' => 'staff/documents/DEL001_a.pdf']);
        StaffEducation::factory()->create(['service_no' => 'DEL001', 'url' => 'staff/education/DEL001_c.pdf']);
        foreach (['photos/DEL001.webp', 'staff/documents/DEL001_a.pdf', 'staff/education/DEL001_c.pdf', 'photos/OTHER.webp'] as $path) {
            $disk->put($path, 'x');
        }

        app(StaffService::class)->delete($staff->id);

        $disk->assertMissing('photos/DEL001.webp');
        $disk->assertMissing('staff/documents/DEL001_a.pdf');
        $disk->assertMissing('staff/education/DEL001_c.pdf');
        $disk->assertExists('photos/OTHER.webp');
    }

    public function test_replacing_a_photo_removes_the_old_one(): void
    {
        $disk = Storage::disk('public');
        $staff = Staff::factory()->create(['service_no' => 'PH001', 'photo' => 'photos/PH001_old.webp']);
        $disk->put('photos/PH001_old.webp', 'old');
        $disk->put('photos/PH001_new.webp', 'new');

        app(StaffService::class)->update($staff->id, ['photo' => 'photos/PH001_new.webp']);

        $disk->assertMissing('photos/PH001_old.webp');
        $disk->assertExists('photos/PH001_new.webp');
    }

    public function test_a_photo_that_cannot_be_stored_is_refused_not_dropped(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff.create', fn () => true);

        // A real image, but the storage refuses every write (as when the CDN is unreachable).
        $disk = \Mockery::mock(\Illuminate\Contracts\Filesystem\Filesystem::class);
        $disk->shouldReceive('put', 'putFileAs', 'putFile')->andReturn(false);
        $disk->shouldReceive('delete')->andReturn(true);
        Storage::set('public', $disk);

        $response = $this->postJson('/api/v1/staff', [
            'service_no' => 'UP001',
            'surname' => 'Test',
            'first_name' => 'Photo',
            'department' => 'QA',
            'status' => 1,
            'photo' => UploadedFile::fake()->image('photo.jpg', 400, 400),
        ]);

        $response->assertStatus(422)->assertJsonValidationErrors('photo');
        $this->assertSame(0, ChangeRequest::count());
    }

    public function test_change_requests_never_show_the_password_hash(): void
    {
        $request = ChangeRequest::create([
            'model_type' => User::class,
            'type' => 'CREATE',
            'data' => ['name' => 'New Admin', 'password' => '$2y$10$abcdefghijklmnopqrstuv'],
            'status' => 'PENDING',
        ]);

        $this->assertSame('(set)', $request->toArray()['data']['password']);
        $this->assertSame('$2y$10$abcdefghijklmnopqrstuv', $request->fresh()->data['password']);
        $this->assertStringNotContainsString('$2y$', $request->toJson());
    }
}
