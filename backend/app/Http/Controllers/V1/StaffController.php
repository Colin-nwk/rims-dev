<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreStaffRequest;
use App\Http\Requests\UpdateStaffRequest;
use App\Models\ChangeRequest;
use App\Models\Staff;
use App\Services\ChangeRequestService;
use App\Services\StaffDirectoryExport;
use App\Traits\ApiResponseTrait;
use App\Traits\FileUploadTrait;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StaffController extends Controller
{
    use ApiResponseTrait, FileUploadTrait;

    protected $changeRequestService;

    protected $staffService;

    public function __construct(
        ChangeRequestService $changeRequestService,
        \App\Services\StaffService $staffService
    ) {
        $this->changeRequestService = $changeRequestService;
        $this->staffService = $staffService;
    }

    public function index(Request $request)
    {
        $this->authorize('staff.view');
        $staff = $this->staffService->directoryPage($request->all());

        return $this->collectionResponse($staff);
    }

    public function store(StoreStaffRequest $request)
    {
        $this->authorize('staff.create');
        $storedPaths = [];
        try {
            $data = $request->validated();

            if (isset($data['education']) && is_array($data['education'])) {
                foreach ($data['education'] as $index => &$edu) {
                    if (isset($edu['url']) && $request->hasFile("education.{$index}.url")) {
                        $type = $edu['type'] ?? 'document';
                        $edu['url'] = $this->storeStaffUpload(
                            $request->file("education.{$index}.url"),
                            'education',
                            "{$data['service_no']}_{$type}_".now()->timestamp,
                            "education.{$index}.url",
                            $storedPaths,
                        );
                    }
                }
            }

            if ($request->hasFile('photo')) {
                $data['photo'] = $this->storeStaffUpload(
                    $request->file('photo'),
                    'photos',
                    "{$data['service_no']}_photo_".now()->timestamp,
                    'photo',
                    $storedPaths,
                );
            }

            $changeRequest = $this->changeRequestService->submit(
                'App\Models\Staff',
                'CREATE',
                $data,
                $request->user(),
                $data['service_no'] ?? null
            );

            return $this->successResponse($changeRequest, 'Staff creation request submitted for approval.', 201);
        } catch (\Exception $e) {
            array_map(fn (string $path) => $this->discardStoredUpload($path), $storedPaths);

            return $this->exceptionResponse($e, 'We could not submit this request. Please try again.');
        }
    }

    public function show(Staff $staff)
    {
        // Allow staff to view their own record without permission
        $user = request()->user();
        $isSelf = ($user instanceof Staff && $user->id === $staff->id);

        if (! $isSelf) {
            $this->authorize('staff.view');
        }

        return $this->successResponse($staff->load([
            'details',
            'education',
            'roles',
            'postingState',
            'zone',
            'prisonRelation',
            'documents',
            'presentRank',
            'initialRank',
            'workDistribution',
            'trainingInstitute',
            'directorate',
            'staffStatus',
            'postings',
            'activePosting',
        ]));
    }

    public function update(UpdateStaffRequest $request, Staff $staff)
    {
        // Allow if user has permission OR if user is updating their own record
        $user = $request->user();
        $isSelf = ($user instanceof Staff && $user->id === $staff->id) || ($user->service_no ?? null) === $staff->service_no;

        if (! $isSelf) {
            $this->authorize('staff.edit');
        }

        $storedPaths = [];
        try {
            $data = $request->validated();

            // Filter to only include fields that were actually sent in the request
            $data = array_filter($data, function ($value, $key) use ($request) {
                return $request->has($key);
            }, ARRAY_FILTER_USE_BOTH);

            $sensitiveFields = [
                'dob',
                'date_of_first_appointment',
                'file_no',
                'service_no',
                'ippis',
                'phone_number',
                'email',
            ];

            $sensitivePayload = [];
            $standardPayload = [];

            foreach ($data as $key => $value) {
                if (in_array($key, $sensitiveFields)) {
                    $sensitivePayload[$key] = $value;
                } elseif ($key === 'details' && is_array($value)) {
                    // Check for sensitive fields inside details (like ippis)
                    if (array_key_exists('ippis', $value)) {
                        $sensitivePayload['details']['ippis'] = $value['ippis'];
                        unset($value['ippis']);
                    }
                    if (! empty($value)) {
                        $standardPayload['details'] = $value;
                    }
                } else {
                    $standardPayload[$key] = $value;
                }
            }

            // Handle file uploads (Photo is standard)
            if ($request->hasFile('photo')) {
                $standardPayload['photo'] = $this->storeStaffUpload(
                    $request->file('photo'),
                    'photos',
                    "{$staff->service_no}_photo_".now()->timestamp,
                    'photo',
                    $storedPaths,
                );
            }

            $responses = DB::transaction(function () use ($sensitivePayload, $standardPayload, $request, $staff) {
                $res = [];
                if (! empty($sensitivePayload)) {
                    $res['sensitive'] = $this->changeRequestService->submit(
                        'App\Models\Staff',
                        'SENSITIVE',
                        $sensitivePayload,
                        $request->user(),
                        $staff->service_no,
                        $staff->id
                    );
                }

                if (! empty($standardPayload)) {
                    $res['standard'] = $this->changeRequestService->submit(
                        'App\Models\Staff',
                        'UPDATE',
                        $standardPayload,
                        $request->user(),
                        $staff->service_no,
                        $staff->id
                    );
                }

                return $res;
            });

            return $this->successResponse($responses, 'Staff update request(s) submitted for approval.');
        } catch (\Exception $e) {
            array_map(fn (string $path) => $this->discardStoredUpload($path), $storedPaths);

            return $this->exceptionResponse($e, 'We could not submit this request. Please try again.');
        }
    }

    /**
     * Submit a staff deletion for approval. The record is only deleted when the request is approved.
     */
    public function destroy(Request $request, Staff $staff)
    {
        $this->authorize('staff.delete');

        try {
            $pending = ChangeRequest::query()
                ->where('model_type', Staff::class)
                ->where('model_id', $staff->id)
                ->where('type', 'DELETE')
                ->where('status', 'PENDING')
                ->exists();

            if ($pending) {
                return $this->errorResponse('A deletion request for this staff member is already pending approval.', 422);
            }

            $changeRequest = $this->changeRequestService->submit(
                Staff::class,
                'DELETE',
                [
                    'service_no' => $staff->service_no,
                    'surname' => $staff->surname,
                    'first_name' => $staff->first_name,
                    'other_names' => $staff->other_names,
                ],
                $request->user(),
                $staff->service_no,
                $staff->id
            );

            return $this->successResponse($changeRequest, 'Staff deletion submitted for approval.', 202);
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'We could not submit this request. Please try again.');
        }
    }

    /**
     * Public ID card verification (QR code scans). Anyone can call this, so it leaves out the
     * identifiers used to verify a staff member's identity (IPPIS, date of birth).
     */
    public function idCard(Request $request, string $serviceNo)
    {
        // The printed card's QR carries a code signed by the server. Without it the endpoint
        // answers like an unknown number, so service numbers can't be walked to list staff.
        $code = (string) $request->query('code', '');
        if ($code === '' || ! hash_equals(Staff::idCardVerificationCode($serviceNo), $code)) {
            return $this->errorResponse('Staff not found.', 404);
        }

        $staff = Staff::with(['postingState', 'presentRank', 'initialRank'])
            ->where('service_no', $serviceNo)
            ->first();

        if (! $staff) {
            return $this->errorResponse('Staff not found.', 404);
        }

        return $this->successResponse($this->idCardPayload($staff, includePrivate: false));
    }

    /**
     * Full ID card data for printing the card (signed-in users with staff view access).
     */
    public function printableIdCard(Staff $staff)
    {
        $this->authorize('staff.view');

        $staff->loadMissing(['postingState', 'presentRank', 'initialRank']);

        return $this->successResponse($this->idCardPayload($staff, includePrivate: true));
    }

    /**
     * @return array<string, mixed>
     */
    private function idCardPayload(Staff $staff, bool $includePrivate): array
    {
        $payload = [
            'service_no' => $staff->service_no,
            'surname' => $staff->surname,
            'first_name' => $staff->first_name,
            'other_names' => $staff->other_names,
            'present_rank' => $staff->present_rank,
            'present_rank_name' => $staff->present_rank_name,
            'initial_rank' => $staff->initial_rank,
            'initial_rank_name' => $staff->initial_rank_name,
            'photo' => $staff->photo,
            'status' => $staff->status,
            'sex' => $staff->sex,
            'posting_state_name' => $staff->postingState?->state,
            'station' => $staff->station,
            'updated_at' => $staff->updated_at,
        ];

        if ($includePrivate) {
            $payload['ippis'] = $staff->ippis;
            $payload['dob'] = $staff->dob?->format('Y-m-d');
            // Printed into the QR code; the public verify page needs it.
            $payload['verify_code'] = Staff::idCardVerificationCode($staff->service_no);
        }

        return $payload;
    }

    /**
     * Serve staff photo with CORS headers for ID card generation
     * This endpoint serves photos through Laravel so CORS middleware is applied
     */
    /**
     * Thumbnail widths the photo endpoint will generate (?w=96).
     */
    private const PHOTO_THUMB_WIDTHS = [64, 96, 128, 160, 256];

    public function servePhoto(Request $request, string $path)
    {
        // Sanitize path to prevent directory traversal
        $path = str_replace(['..', '//'], '', $path);

        // Only allow serving from photos directory
        if (! str_starts_with($path, 'photos/')) {
            $path = 'photos/'.$path;
        }

        $disk = Storage::disk('public');
        $width = (int) $request->query('w', 0);
        $bytes = null;

        if (in_array($width, self::PHOTO_THUMB_WIDTHS, true) && ! str_starts_with($path, 'photos/thumbs/')) {
            $thumbPath = 'photos/thumbs/'.$width.'/'.str_replace('/', '_', substr($path, strlen('photos/'))).'.jpg';
            $bytes = $this->readStoredFile($disk, $thumbPath);

            if ($bytes === null) {
                $original = $this->readStoredFile($disk, $path);
                if ($original === null) {
                    abort(404, 'Photo not found');
                }

                $thumbnail = $this->makePhotoThumbnail($original, $width);
                if ($thumbnail !== null) {
                    try {
                        $disk->put($thumbPath, $thumbnail);
                    } catch (\Throwable $e) {
                        report($e);
                    }
                }
                $bytes = $thumbnail ?? $original;
            }
        } else {
            $bytes = $this->readStoredFile($disk, $path);
        }

        if ($bytes === null) {
            abort(404, 'Photo not found');
        }

        $mimeType = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes) ?: 'application/octet-stream';

        return response($bytes, 200)
            ->header('Content-Type', $mimeType)
            ->header('Cache-Control', 'public, max-age=31536000');
    }

    /**
     * Read a file in a single storage call; null when it does not exist.
     */
    private function readStoredFile(\Illuminate\Contracts\Filesystem\Filesystem $disk, string $path): ?string
    {
        try {
            $contents = $disk->get($path);
        } catch (\Throwable) {
            return null;
        }

        return is_string($contents) ? $contents : null;
    }

    /**
     * Scale a photo so its shorter side is $width (JPEG). Returns null when the image
     * is already small enough or cannot be processed, so the original is served.
     */
    private function makePhotoThumbnail(string $bytes, int $width): ?string
    {
        if (! function_exists('imagecreatefromstring')) {
            return null;
        }

        $source = @imagecreatefromstring($bytes);
        if ($source === false) {
            return null;
        }

        $source = $this->applyExifOrientation($source, $bytes);
        $sourceWidth = imagesx($source);
        $sourceHeight = imagesy($source);
        $scale = $width / min($sourceWidth, $sourceHeight);

        if ($scale >= 1) {
            imagedestroy($source);

            return null;
        }

        $targetWidth = max(1, (int) round($sourceWidth * $scale));
        $targetHeight = max(1, (int) round($sourceHeight * $scale));
        $target = imagecreatetruecolor($targetWidth, $targetHeight);
        imagefill($target, 0, 0, imagecolorallocate($target, 255, 255, 255));
        imagecopyresampled($target, $source, 0, 0, 0, 0, $targetWidth, $targetHeight, $sourceWidth, $sourceHeight);

        ob_start();
        imagejpeg($target, null, 82);
        $jpeg = (string) ob_get_clean();

        imagedestroy($source);
        imagedestroy($target);

        return $jpeg !== '' ? $jpeg : null;
    }

    /**
     * Phone photos store rotation in EXIF; GD drops it, so apply it before resizing.
     */
    private function applyExifOrientation(\GdImage $image, string $bytes): \GdImage
    {
        if (! function_exists('exif_read_data') || ! str_starts_with($bytes, "\xFF\xD8")) {
            return $image;
        }

        $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($bytes));
        $angle = match ((int) ($exif['Orientation'] ?? 1)) {
            3 => 180,
            6 => -90,
            8 => 90,
            default => 0,
        };

        if ($angle === 0) {
            return $image;
        }

        $rotated = imagerotate($image, $angle, 0);

        return $rotated !== false ? $rotated : $image;
    }

    public function assignRole(Request $request, Staff $staff)
    {
        $this->authorize('staff.delete');
        $request->validate([
            'role_id' => 'required|exists:roles,id',
        ]);

        $staff->assignRole($request->role_id);

        return $this->successResponse($staff->load('roles'), 'Role assigned successfully');
    }

    public function removeRole(Staff $staff, $roleId)
    {
        $this->authorize('staff.delete');
        $staff->removeRole($roleId);

        return $this->successResponse($staff->load('roles'), 'Role removed successfully');
    }

    /**
     * Export staff data with minimal relationships for performance
     * Only loads essential data needed for Excel export
     */
    public function export(Request $request)
    {
        $this->authorize('staff.view');

        $user = $request->user();
        $includeSensitive = $user->can('staff.export_sensitive');

        $query = Staff::select([
            'id',
            'service_no',
            'surname',
            'first_name',
            'other_names',
            'email',
            'phone_number',
            'sex',
            'dob',
            'state_of_origin',
            'lga',
            'present_rank',
            'initial_rank',
            'level',
            'step',
            'department',
            'work_distribution_id',
            'training_institute_id',
            'directorate_id',
            'staff_status_id',
            'duty',
            'posting_category',
            'station',
            'posting_state_id',
            'zone_id',
            'prison',
            'date_of_first_appointment',
            'present_appointment_date',
            'command_post_date',
            'file_no',
            'ippis',
            'status',
            'is_verified',
            'created_at',
        ])
            ->with([
                // Identity, bank, pension and next-of-kin details only for those allowed to export them.
                'details:'.implode(',', $includeSensitive
                    ? ['service_no', 'nin', 'bvn', 'place_of_birth', 'contact_address', 'permanent_home_address', 'blood_group', 'genotype', 'marital_status', 'pfa_name', 'pension_pin', 'next_of_kin_name', 'next_of_kin_phone', 'next_of_kin_relationship', 'bank_name', 'account_number', 'account_name']
                    : ['service_no', 'place_of_birth', 'blood_group', 'genotype', 'marital_status']),
                'presentRank:id,title',
                'initialRank:id,title',
                'workDistribution:id,name',
                'trainingInstitute:id,name',
                'directorate:id,name',
                'staffStatus:id,name',
            ])
            ->filter($request->all());

        $data = $query->paginate($request->per_page ?? 5000);

        // Exports copy personal data out of the system: keep a record of who took what.
        Log::info('Staff export', [
            'user_id' => $user->getKey(),
            'user_type' => $user::class,
            'page' => $data->currentPage(),
            'rows' => $data->count(),
            'total' => $data->total(),
            'sensitive' => $includeSensitive,
            'filters' => $request->except(['page', 'per_page']),
        ]);

        // Transform data to include rank names directly
        $data->getCollection()->transform(function ($staff) {
            $staff->present_rank_name = $staff->presentRank?->title;
            $staff->initial_rank_name = $staff->initialRank?->title;
            // Calculate retirement date if needed
            $staff->retirement_date_formatted = $staff->retirement_date_formatted;

            return $staff;
        });

        return $this->collectionResponse($data);
    }

    /**
     * The staff directory as a CSV file built on the server, with the directory's filters.
     * NIN, BVN, address, pension, bank and next-of-kin columns need staff.export_sensitive.
     */
    public function exportCsv(Request $request, StaffDirectoryExport $export): StreamedResponse
    {
        $this->authorize('staff.view');

        $user = $request->user();
        $includeSensitive = $user->can('staff.export_sensitive');
        $filters = $request->except(['page', 'per_page', 'sort', 'sort_dir']);
        $query = $export->query($filters, $includeSensitive);

        // Exports copy personal data out of the system: keep a record of who took what.
        Log::info('Staff export', [
            'user_id' => $user->getKey(),
            'user_type' => $user::class,
            'format' => 'csv',
            'rows' => (clone $query)->toBase()->getCountForPagination(),
            'sensitive' => $includeSensitive,
            'filters' => $filters,
        ]);

        return $export->download($query, $includeSensitive, 'Staff_Directory_'.now()->format('Y-m-d').'.csv');
    }

    /**
     * Reset password for a staff member (Admin only)
     */
    public function resetPassword(Request $request, Staff $staff)
    {
        $this->authorize('staff.edit');

        $request->validate([
            'password' => 'required|string|min:5|confirmed',
        ]);

        $staff->update([
            'password' => Hash::make($request->password),
        ]);

        return $this->successResponse(null, 'Staff password has been reset successfully');
    }

    /**
     * Store a staff upload or fail with a 422 on that field. Paths stored so far are collected
     * in $storedPaths so they can be removed if the request then fails.
     *
     * @param  array<int, string>  $storedPaths
     */
    private function storeStaffUpload(UploadedFile $file, string $directory, string $baseName, string $field, array &$storedPaths): string
    {
        try {
            $path = $this->storeUploadOrFail($file, $directory, $baseName)['path'];
        } catch (\Exception $e) {
            throw ValidationException::withMessages([$field => $e->getMessage()]);
        }
        $storedPaths[] = $path;

        return $path;
    }
}
