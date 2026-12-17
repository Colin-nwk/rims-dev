<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Staff;
use App\Models\User;
use App\Notifications\PasswordResetNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/**
 * Pages outside the portals (login, registration, password reset, public complaints, ID card
 * QR checks) are reachable without signing in, so they must not leak or accept too much.
 */
class PublicEndpointsHardeningTest extends TestCase
{
    use RefreshDatabase;

    private function staffWithResetToken(string $token, \DateTimeInterface $createdAt): Staff
    {
        $staff = Staff::factory()->create(['email' => 'reset.me@example.com', 'password' => Hash::make('oldpass')]);
        DB::table('staff_password_reset_tokens')->insert([
            'email' => $staff->email,
            'token' => Hash::make($token),
            'created_at' => $createdAt,
        ]);

        return $staff;
    }

    public function test_expired_staff_reset_token_is_rejected(): void
    {
        $staff = $this->staffWithResetToken('expired-token', now()->subMinutes(90));

        $this->postJson('/api/v1/staff/reset-password', [
            'service_no' => $staff->service_no,
            'token' => 'expired-token',
            'password' => 'newpass1',
            'password_confirmation' => 'newpass1',
        ])->assertStatus(422)->assertJsonPath('message', 'This password reset token is invalid or has expired.');

        $this->assertTrue(Hash::check('oldpass', $staff->fresh()->password));
    }

    public function test_fresh_staff_reset_token_still_works(): void
    {
        $staff = $this->staffWithResetToken('fresh-token', now()->subMinutes(10));

        $this->postJson('/api/v1/staff/reset-password', [
            'service_no' => $staff->service_no,
            'token' => 'fresh-token',
            'password' => 'newpass1',
            'password_confirmation' => 'newpass1',
        ])->assertOk();

        $this->assertTrue(Hash::check('newpass1', $staff->fresh()->password));
    }

    public function test_reset_link_encodes_special_characters_in_the_email(): void
    {
        $user = User::factory()->create(['email' => 'first+admin@example.com']);
        $mail = (new PasswordResetNotification('tok/en+1', 'https://rims.test/reset-password', 'user'))->toMail($user);

        parse_str((string) parse_url($mail->actionUrl, PHP_URL_QUERY), $query);

        $this->assertSame('first+admin@example.com', $query['email']);
        $this->assertSame('tok/en+1', $query['token']);
    }

    public function test_staff_forgot_password_matches_email_case_insensitively(): void
    {
        Notification::fake();
        $staff = Staff::factory()->create(['email' => 'Mixed.Case@Example.com']);

        $this->postJson('/api/v1/staff/forgot-password', [
            'service_no' => $staff->service_no,
            'email' => ' mixed.case@example.com ',
        ])->assertOk();

        Notification::assertSentTo($staff, PasswordResetNotification::class);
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

        $response = $this->getJson("/api/v1/staff/id-card/{$staff->service_no}")->assertOk();

        $response->assertJsonPath('data.service_no', $staff->service_no)
            ->assertJsonMissingPath('data.ippis')
            ->assertJsonMissingPath('data.dob');
        $this->assertStringNotContainsString('SECRET-IPPIS', $response->getContent());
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
            ->assertJsonPath('data.dob', '1985-03-04');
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
