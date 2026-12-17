<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\User;
use App\Traits\ApiResponseTrait;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class StaffDirectoryPerformanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_directory_list_returns_row_fields_without_heavy_relations(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);

        $staff = Staff::factory()->create();
        StaffDocument::factory()->create(['service_no' => $staff->service_no]);

        $row = $this->getJson('/api/v1/staff')->assertOk()->json('data.data.0');

        $this->assertSame($staff->service_no, $row['service_no']);
        $this->assertArrayHasKey('roles', $row);
        $this->assertArrayHasKey('present_rank_name', $row);
        foreach (['documents', 'education', 'postings', 'details', 'active_posting'] as $heavyRelation) {
            $this->assertArrayNotHasKey($heavyRelation, $row);
        }
    }

    private function storePhoto(int $width, int $height): string
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, imagecolorallocate($image, 30, 120, 60));
        ob_start();
        imagepng($image);
        $png = (string) ob_get_clean();
        imagedestroy($image);

        Storage::disk('public')->put('photos/sample.png', $png);

        return $png;
    }

    public function test_photo_thumbnail_is_generated_once_and_served_small(): void
    {
        Storage::fake('public');
        $this->storePhoto(400, 300);

        $response = $this->get('/api/v1/staff/photo/photos/sample.png?w=96')->assertOk();

        $this->assertSame('image/jpeg', $response->headers->get('Content-Type'));
        [$thumbWidth, $thumbHeight] = getimagesizefromstring($response->getContent());
        $this->assertSame(96, min($thumbWidth, $thumbHeight));
        Storage::disk('public')->assertExists('photos/thumbs/96/sample.png.jpg');

        // Second request is served from the stored thumbnail
        $this->get('/api/v1/staff/photo/photos/sample.png?w=96')
            ->assertOk()
            ->assertHeader('Content-Type', 'image/jpeg');
    }

    public function test_photo_without_size_or_with_unsupported_size_serves_original(): void
    {
        Storage::fake('public');
        $original = $this->storePhoto(400, 300);

        $plain = $this->get('/api/v1/staff/photo/photos/sample.png')->assertOk();
        $this->assertSame('image/png', $plain->headers->get('Content-Type'));
        $this->assertSame($original, $plain->getContent());

        $this->get('/api/v1/staff/photo/photos/sample.png?w=999')
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png');

        Storage::disk('public')->assertMissing('photos/thumbs/999/sample.png.jpg');
    }

    public function test_small_photo_is_not_upscaled_and_missing_photo_is_404(): void
    {
        Storage::fake('public');
        $this->storePhoto(60, 60);

        $this->get('/api/v1/staff/photo/photos/sample.png?w=96')
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png');

        $this->get('/api/v1/staff/photo/photos/missing.png?w=96')->assertNotFound();
        $this->get('/api/v1/staff/photo/photos/missing.png')->assertNotFound();
    }

    public function test_exception_response_hides_internal_errors_but_keeps_intentional_messages(): void
    {
        $controller = new class
        {
            use ApiResponseTrait;

            public function respond(\Throwable $exception)
            {
                return $this->exceptionResponse($exception, 'Friendly fallback.');
            }
        };

        $internal = $controller->respond(new \RuntimeException('SQLSTATE[42S02]: Base table not found'));
        $this->assertSame(500, $internal->getStatusCode());
        $this->assertSame('Friendly fallback.', $internal->getData(true)['message']);

        $intentional = $controller->respond(new \Exception('Request is not pending.'));
        $this->assertSame(400, $intentional->getStatusCode());
        $this->assertSame('Request is not pending.', $intentional->getData(true)['message']);
    }
}
