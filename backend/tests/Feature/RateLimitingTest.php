<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RateLimitingTest extends TestCase
{
    use RefreshDatabase;

    private const PROXY_IP = '10.0.0.5';

    /**
     * A login attempt arriving through the hosting proxy, as it does in production.
     */
    private function staffLoginThroughProxy(string $serviceNo, string $clientIp): TestResponse
    {
        return $this->withServerVariables(['REMOTE_ADDR' => self::PROXY_IP])
            ->withHeader('X-Forwarded-For', $clientIp)
            ->postJson('/api/v1/staff/login', ['service_no' => $serviceNo, 'password' => 'wrong-password']);
    }

    public function test_users_behind_the_same_proxy_do_not_share_a_login_limit(): void
    {
        for ($attempt = 1; $attempt <= 15; $attempt++) {
            $response = $this->staffLoginThroughProxy('SAMEACCOUNT', '197.210.0.'.$attempt);

            $this->assertNotSame(429, $response->status(), "Attempt {$attempt} from its own client IP was throttled.");
        }
    }

    public function test_many_people_on_one_network_can_all_log_in(): void
    {
        // First-time staff confirm their details, set a password, then log in: three requests each.
        for ($person = 1; $person <= 60; $person++) {
            $details = ['service_no' => 'STAFF'.$person, 'file_no' => 'F'.$person, 'ippis' => 'I'.$person];
            $steps = [
                ['/api/v1/staff/confirm', $details],
                ['/api/v1/staff/set-password', $details + ['password' => 'secret1', 'password_confirmation' => 'secret1']],
                ['/api/v1/staff/login', ['service_no' => 'STAFF'.$person, 'password' => 'secret1']],
            ];

            foreach ($steps as [$url, $payload]) {
                $response = $this->withServerVariables(['REMOTE_ADDR' => self::PROXY_IP])
                    ->withHeader('X-Forwarded-For', '41.58.10.10')
                    ->postJson($url, $payload);

                $this->assertNotSame(429, $response->status(), "Person {$person} was throttled on {$url}.");
            }
        }
    }

    public function test_repeated_attempts_on_one_account_get_a_429_with_retry_after(): void
    {
        for ($attempt = 1; $attempt <= 10; $attempt++) {
            $this->assertNotSame(429, $this->staffLoginThroughProxy('TARGET1', '41.58.10.10')->status());
        }

        $response = $this->staffLoginThroughProxy('TARGET1', '41.58.10.10');

        $response->assertStatus(429)
            ->assertHeader('Retry-After')
            ->assertJson([
                'status' => 'Error',
                'message' => 'Too many authentication attempts. Please try again later.',
            ]);
        $this->assertGreaterThan(0, $response->json('retry_after'));

        // Another account on the same network is unaffected.
        $this->assertNotSame(429, $this->staffLoginThroughProxy('SOMEONEELSE', '41.58.10.10')->status());
    }

    public function test_account_identifier_is_normalised(): void
    {
        foreach (['target1', 'TARGET1', ' Target1 ', 'tArGeT1', 'TARGET1', 'target1 ', 'Target1', 'TARGET1', 'target1', 'tARGET1'] as $variant) {
            $this->assertNotSame(429, $this->staffLoginThroughProxy($variant, '41.58.10.10')->status());
        }

        $this->staffLoginThroughProxy('target1', '41.58.10.10')->assertStatus(429);
    }

    public function test_one_ip_trying_many_accounts_hits_the_per_ip_ceiling(): void
    {
        config(['security.rate_limits.auth_per_ip' => 3]);

        for ($account = 1; $account <= 3; $account++) {
            $this->assertNotSame(429, $this->staffLoginThroughProxy('ACCOUNT'.$account, '41.58.10.10')->status());
        }

        $this->staffLoginThroughProxy('ACCOUNT4', '41.58.10.10')->assertStatus(429);
        $this->assertNotSame(429, $this->staffLoginThroughProxy('ACCOUNT4', '41.58.10.99')->status());
    }

    public function test_admin_login_is_limited_per_email(): void
    {
        for ($attempt = 1; $attempt <= 10; $attempt++) {
            $this->assertNotSame(429, $this->postJson('/api/v1/user/login', ['email' => 'admin@example.com', 'password' => 'wrong'])->status());
        }

        $this->postJson('/api/v1/user/login', ['email' => 'admin@example.com', 'password' => 'wrong'])->assertStatus(429);
        $this->assertNotSame(429, $this->postJson('/api/v1/user/login', ['email' => 'other@example.com', 'password' => 'wrong'])->status());
    }

    public function test_signed_in_api_limit_is_per_account(): void
    {
        config(['security.rate_limits.api_per_account' => 2]);

        $firstStaff = Staff::factory()->create();
        $secondStaff = Staff::factory()->create();

        Sanctum::actingAs($firstStaff);
        $this->getJson('/api/v1/staff/user')->assertOk();
        $this->getJson('/api/v1/staff/user')->assertOk();
        $this->getJson('/api/v1/staff/user')->assertStatus(429)->assertHeader('Retry-After');

        Sanctum::actingAs($secondStaff);
        $this->getJson('/api/v1/staff/user')->assertOk();
    }

    public function test_token_signed_in_users_on_one_network_have_separate_limits(): void
    {
        config(['security.rate_limits.api_per_account' => 2]);

        $firstToken = Staff::factory()->create()->createToken('test')->plainTextToken;
        $secondToken = Staff::factory()->create()->createToken('test')->plainTextToken;

        $request = fn (string $token): TestResponse => $this->withServerVariables(['REMOTE_ADDR' => self::PROXY_IP])
            ->withHeader('X-Forwarded-For', '41.58.10.10')
            ->withToken($token)
            ->getJson('/api/v1/staff/user');

        $request($firstToken)->assertOk();
        $request($firstToken)->assertOk();
        $request($firstToken)->assertStatus(429);

        $this->app['auth']->forgetGuards();
        $request($secondToken)->assertOk();
    }

    public function test_staff_and_admin_with_the_same_id_do_not_share_a_limit(): void
    {
        config(['security.rate_limits.api_per_account' => 1]);

        $staff = Staff::factory()->create();
        $admin = User::factory()->create(['status' => 1]);
        $admin->forceFill(['id' => $staff->id])->save();

        Sanctum::actingAs($staff);
        $this->getJson('/api/v1/staff/user')->assertOk();

        Sanctum::actingAs($admin->fresh());
        $this->getJson('/api/v1/user/me')->assertOk();
    }

    public function test_sensitive_actions_have_their_own_tighter_limit(): void
    {
        config(['security.rate_limits.sensitive_per_account' => 1]);

        Sanctum::actingAs(Staff::factory()->create());
        $payload = ['current_password' => 'not-it', 'password' => 'newpass', 'password_confirmation' => 'newpass'];

        $this->assertNotSame(429, $this->postJson('/api/v1/staff/change-password', $payload)->status());
        $this->postJson('/api/v1/staff/change-password', $payload)
            ->assertStatus(429)
            ->assertJson(['message' => 'Too many requests to this action. Please try again later.']);

        // Ordinary endpoints are still available.
        $this->getJson('/api/v1/staff/user')->assertOk();
    }
}
