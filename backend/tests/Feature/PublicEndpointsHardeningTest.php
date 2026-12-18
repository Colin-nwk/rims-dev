<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * Pages outside the portals (login, registration, public complaints, ID card
 * QR checks) are reachable without signing in, so they must not leak or accept too much.
 */
class PublicEndpointsHardeningTest extends TestCase
{
    use RefreshDatabase;

    public function test_password_reset_by_email_is_not_offered(): void
    {
        // Forgotten passwords are reset by an administrator; the system sends no email.
        foreach (['staff/forgot-password', 'staff/reset-password', 'user/forgot-password', 'user/reset-password'] as $path) {
            // 405 where a GET-only address such as staff/{staff} shares the path: there is no POST handler.
            $status = $this->postJson("/api/v1/{$path}", ['email' => 'someone@example.com'])->status();
            $this->assertContains($status, [404, 405], "POST {$path} returned {$status}");
        }
    }

    public function test_confirm_tells_staff_with_a_password_to_sign_in_instead(): void
    {
        $staff = Staff::factory()->create(['file_no' => 'F-1', 'ippis' => 'IP-1', 'password' => Hash::make('secret')]);

        $this->postJson('/api/v1/staff/confirm', ['service_no' => $staff->service_no, 'file_no' => 'F-1', 'ippis' => 'IP-1'])
            ->assertStatus(409)
            ->assertJsonPath('status', 'Error');
    }

    public function test_confirm_mismatch_message_names_the_fields_on_the_form(): void
    {
        $this->postJson('/api/v1/staff/confirm', ['service_no' => 'NOPE', 'file_no' => 'X', 'ippis' => 'Y'])
            ->assertNotFound()
            ->assertJsonPath('message', 'Service number, file number and IPPIS do not match our records.');
    }

    public function test_public_id_card_hides_ippis_and_date_of_birth(): void
    {
        $staff = Staff::factory()->create(['ippis' => 'SECRET-IPPIS', 'dob' => '1985-03-04']);

        $code = Staff::idCardVerificationCode($staff->service_no);
        $response = $this->getJson("/api/v1/staff/id-card/{$staff->service_no}?code={$code}")->assertOk();

        $response->assertJsonPath('data.service_no', $staff->service_no)
            ->assertJsonMissingPath('data.verify_code')
            ->assertJsonMissingPath('data.ippis')
            ->assertJsonMissingPath('data.dob');
        $this->assertStringNotContainsString('SECRET-IPPIS', $response->getContent());
    }

    public function test_public_id_card_needs_the_code_from_the_printed_qr(): void
    {
        $staff = Staff::factory()->create();

        // Without a code, or with a wrong one, a real number looks exactly like an unknown one.
        $this->getJson("/api/v1/staff/id-card/{$staff->service_no}")
            ->assertNotFound()->assertJsonPath('message', 'Staff not found.');
        $this->getJson("/api/v1/staff/id-card/{$staff->service_no}?code=0000000000000000")
            ->assertNotFound()->assertJsonPath('message', 'Staff not found.');
        // A code for another number doesn't open this one.
        $other = Staff::idCardVerificationCode('SOMEONE-ELSE');
        $this->getJson("/api/v1/staff/id-card/{$staff->service_no}?code={$other}")->assertNotFound();
    }

    public function test_printable_id_card_includes_private_fields_for_authorised_users_only(): void
    {
        $staff = Staff::factory()->create(['ippis' => 'PRINT-IPPIS', 'dob' => '1985-03-04']);
        $viewer = Staff::factory()->create();

        $this->getJson("/api/v1/staff/{$staff->service_no}/id-card")->assertUnauthorized();

        $this->actingAs($viewer, 'sanctum')
            ->getJson("/api/v1/staff/{$staff->service_no}/id-card")
            ->assertForbidden();

        Gate::define('staff.view', fn () => true);
        $this->actingAs($viewer, 'sanctum')
            ->getJson("/api/v1/staff/{$staff->service_no}/id-card")
            ->assertOk()
            ->assertJsonPath('data.ippis', 'PRINT-IPPIS')
            ->assertJsonPath('data.dob', '1985-03-04')
            ->assertJsonPath('data.verify_code', Staff::idCardVerificationCode($staff->service_no));
    }

    public function test_public_complaint_message_is_plain_text_and_response_hides_the_staff_record(): void
    {
        $staff = Staff::factory()->create(['service_no' => 'PUB-1', 'ippis' => 'PUB-IPPIS', 'email' => 'private@example.com']);

        $response = $this->postJson('/api/v1/complaints/public', [
            'first_name' => 'Ada',
            'last_name' => 'Obi',
            'ippis' => 'PUB-IPPIS',
            'service_no' => 'PUB-1',
            'related_to' => 'Others',
            'subject' => 'Cannot log in',
            'message' => "Line one\n<script>alert(1)</script>",
        ])->assertCreated();

        $response->assertJsonPath('data.subject', 'Cannot log in')
            ->assertJsonMissingPath('data.creator');
        $this->assertStringNotContainsString('private@example.com', $response->getContent());

        $content = Complaint::query()->latest('id')->firstOrFail()->messages()->first()->content;
        $this->assertStringContainsString('Line one<br />', $content);
        $this->assertStringContainsString('&lt;script&gt;', $content);
        $this->assertStringNotContainsString('<script>', $content);
        $this->assertSame($staff->id, Complaint::query()->latest('id')->value('created_by'));
    }

    public function test_public_complaint_rejects_oversized_input(): void
    {
        $this->postJson('/api/v1/complaints/public', [
            'first_name' => 'Ada',
            'last_name' => 'Obi',
            'ippis' => str_repeat('9', 60),
            'service_no' => 'PUB-1',
            'related_to' => 'Others',
            'subject' => 'Too long',
            'message' => str_repeat('a', 5001),
        ])->assertStatus(422)->assertJsonValidationErrors(['ippis', 'message']);
    }
}
