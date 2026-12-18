<?php

namespace Tests\Unit;

use App\Services\ImageOptimizer;
use App\Traits\FileUploadTrait;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ImageOptimizerTest extends TestCase
{
    use FileUploadTrait;

    protected function setUp(): void
    {
        parent::setUp();

        if (! (new ImageOptimizer)->isSupported()) {
            $this->markTestSkipped('GD with WebP support is required.');
        }
    }

    private function noisyJpeg(int $width, int $height): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);

        for ($i = 0; $i < 4000; $i++) {
            imagesetpixel($image, random_int(0, $width - 1), random_int(0, $height - 1), random_int(0, 0xFFFFFF));
        }

        $path = tempnam(sys_get_temp_dir(), 'img').'.jpg';
        imagejpeg($image, $path, 100);

        return new UploadedFile($path, 'scan.jpg', 'image/jpeg', null, true);
    }

    public function test_it_downscales_and_converts_to_smaller_webp(): void
    {
        $file = $this->noisyJpeg(3000, 2000);

        $result = (new ImageOptimizer)->optimize($file, 800, 80);

        $this->assertNotNull($result);
        $this->assertSame('webp', $result['extension']);
        $this->assertLessThan($file->getSize(), strlen($result['contents']));

        [$width, $height] = getimagesizefromstring($result['contents']);
        $this->assertSame(800, $width);
        $this->assertSame(533, $height);
    }

    public function test_it_ignores_pdfs(): void
    {
        $pdf = UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf');

        $this->assertNull((new ImageOptimizer)->optimize($pdf, 800, 80));
    }

    public function test_upload_file_stores_photo_as_webp(): void
    {
        Storage::fake('public');

        $path = $this->uploadFile($this->noisyJpeg(2400, 1600), 'photos', 'public', '12345_photo_1');

        $this->assertSame('photos/12345_photo_1.webp', $path);
        Storage::disk('public')->assertExists($path);
        $this->assertSame('image/webp', Storage::disk('public')->mimeType($path));
    }

    public function test_upload_file_keeps_pdf_untouched(): void
    {
        Storage::fake('public');

        $path = $this->uploadFile(
            UploadedFile::fake()->create('cert.pdf', 100, 'application/pdf'),
            'staff/documents',
            'public',
            '12345_cert_1'
        );

        $this->assertSame('staff/documents/12345_cert_1.pdf', $path);
        Storage::disk('public')->assertExists($path);
    }

    public function test_upload_file_keeps_document_images_as_jpeg(): void
    {
        Storage::fake('public');

        $path = $this->uploadFile($this->noisyJpeg(3000, 2000), 'staff/documents', 'public', '12345_passport_1');

        $this->assertSame('staff/documents/12345_passport_1.jpg', $path);
        $this->assertSame('image/jpeg', Storage::disk('public')->mimeType($path));
        [$width] = getimagesizefromstring(Storage::disk('public')->get($path));
        $this->assertSame(2000, $width);
        $this->assertSame(strlen(Storage::disk('public')->get($path)), $this->lastStoredSize);
    }
}
