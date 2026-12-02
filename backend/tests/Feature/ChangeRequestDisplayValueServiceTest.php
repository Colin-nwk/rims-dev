<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Level;
use App\Models\Prison;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffPosting;
use App\Models\State;
use App\Models\User;
use App\Services\ChangeRequestDisplayValueService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ChangeRequestDisplayValueServiceTest extends TestCase
{
    use RefreshDatabase;

    private function dataLabels(string $modelType, array $data): array
    {
        $changeRequest = new ChangeRequest([
            'model_type' => $modelType,
            'type' => 'UPDATE',
            'data' => $data,
            'status' => 'PENDING',
        ]);

        return app(ChangeRequestDisplayValueService::class)->mapsFor($changeRequest)['data_ui'];
    }

    public function test_staff_status_flags_and_level_are_humanized(): void
    {
        Level::create(['level' => 'Level 8', 'level_number' => 8, 'status' => true]);

        $labels = $this->dataLabels(Staff::class, [
            'status' => '1',
            'is_verified' => '0',
            'level' => '8',
            'details' => ['is_deformed' => '1', 'is_convicted' => false],
        ]);

        $this->assertSame('Active', $labels['status']);
        $this->assertSame('No', $labels['is_verified']);
        $this->assertSame('Level 8', $labels['level']);
        $this->assertSame('Yes', $labels['details.is_deformed']);
        $this->assertSame('No', $labels['details.is_convicted']);

        $this->assertSame('Inactive', $this->dataLabels(Staff::class, ['status' => 0])['status']);
        $this->assertSame('Level 12', $this->dataLabels(Staff::class, ['level' => 12])['level']);
    }

    public function test_document_posting_and_user_codes_are_humanized(): void
    {
        $document = $this->dataLabels(StaffDocument::class, [
            'document_type' => 'birth_certificate',
            'verification_status' => 'pending',
            'file_size' => 524288,
        ]);
        $this->assertSame('Birth Certificate', $document['document_type']);
        $this->assertSame('Pending', $document['verification_status']);
        $this->assertSame('512 KB', $document['file_size']);

        $posting = $this->dataLabels(StaffPosting::class, ['status' => 'completed']);
        $this->assertSame('Completed', $posting['status']);

        $user = $this->dataLabels(User::class, ['status' => 'suspended', 'password' => '$2y$12$hash']);
        $this->assertSame('Suspended', $user['status']);
        $this->assertSame('Changed (hidden)', $user['password']);
    }

    public function test_posting_model_is_aliased_to_change_request_keys(): void
    {
        $state = State::factory()->create(['state' => 'Kwara']);
        $prison = Prison::factory()->create(['state_id' => $state->id, 'prison_name' => 'Ilorin']);
        $posting = StaffPosting::factory()->create([
            'posting_category' => 'custodial_center',
            'state_id' => $state->id,
            'prison_id' => $prison->id,
        ]);

        $changeRequest = ChangeRequest::create([
            'model_type' => StaffPosting::class,
            'model_id' => $posting->id,
            'type' => 'UPDATE',
            'data' => ['posting_state_id' => $state->id, 'prison' => $prison->id],
            'status' => 'PENDING',
        ]);

        $service = app(ChangeRequestDisplayValueService::class);
        $model = $service->presentModel($changeRequest);

        $this->assertSame($state->id, $model['posting_state_id']);
        $this->assertSame($prison->id, $model['prison']);

        $modelLabels = $service->mapsFor($changeRequest)['model_ui'];
        $this->assertSame('Kwara', $modelLabels['posting_state_id']);
        $this->assertSame('Ilorin', $modelLabels['prison']);
    }
}
