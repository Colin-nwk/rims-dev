<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LoginPerformanceTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<int, string>
     */
    private function captureWriteQueries(callable $callback): array
    {
        $writes = [];
        DB::listen(function (QueryExecuted $query) use (&$writes): void {
            if (preg_match('/^\s*(insert|update|delete)/i', $query->sql)) {
                $writes[] = $query->sql;
            }
        });

        $callback();

        return $writes;
    }

    public function test_failed_logins_answer_without_sleeping(): void
    {
        Staff::factory()->create(['service_no' => 'KNOWN1', 'password' => 'right-password']);

        // Warm up routing, the container and the dummy hash before timing anything.
        $this->postJson('/api/v1/staff/login', ['service_no' => 'NOBODY', 'password' => 'wrong'])->assertStatus(422);
        $this->postJson('/api/v1/user/login', ['email' => 'nobody@example.com', 'password' => 'wrong'])->assertStatus(422);

        $startedAt = microtime(true);
        for ($attempt = 1; $attempt <= 4; $attempt++) {
            $this->postJson('/api/v1/staff/login', ['service_no' => 'KNOWN1', 'password' => 'wrong'])->assertStatus(422);
            $this->postJson('/api/v1/staff/login', ['service_no' => 'NOBODY', 'password' => 'wrong'])->assertStatus(422);
            $this->postJson('/api/v1/user/login', ['email' => 'nobody@example.com', 'password' => 'wrong'])->assertStatus(422);
        }

        // The old code slept 100-300 ms per failure: twelve failures would take at least 1.2 s.
        $this->assertLessThan(1.2, microtime(true) - $startedAt);
    }

    public function test_unknown_account_still_runs_a_hash_check(): void
    {
        Hash::spy();

        $this->postJson('/api/v1/staff/login', ['service_no' => 'NOBODY', 'password' => 'wrong'])->assertStatus(422);

        Hash::shouldHaveReceived('check')->once();
    }

    public function test_staff_without_a_password_cannot_log_in(): void
    {
        $staff = Staff::factory()->create(['service_no' => 'NEWSTAFF']);
        $staff->forceFill(['password' => null])->saveQuietly();

        $this->postJson('/api/v1/staff/login', ['service_no' => 'NEWSTAFF', 'password' => ''])->assertStatus(422);
        $this->postJson('/api/v1/staff/login', ['service_no' => 'NEWSTAFF', 'password' => 'anything'])->assertStatus(422);
    }

    public function test_staff_login_writes_the_token_once_with_its_ip(): void
    {
        Staff::factory()->create(['service_no' => 'FAST1', 'password' => 'secret1']);

        $writes = $this->captureWriteQueries(function (): void {
            $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.5'])
                ->withHeader('X-Forwarded-For', '197.210.0.9')
                ->postJson('/api/v1/staff/login', ['service_no' => 'FAST1', 'password' => 'secret1'])
                ->assertOk()
                ->assertJsonStructure(['data' => ['access_token', 'user', 'roles', 'permissions']]);
        });

        $tokenWrites = array_filter($writes, fn (string $sql): bool => str_contains($sql, 'personal_access_tokens'));
        $this->assertCount(1, $tokenWrites, 'Expected a single insert into personal_access_tokens.');
        $this->assertSame('197.210.0.9', PersonalAccessToken::query()->sole()->ip_address);
    }

    public function test_issued_token_authenticates_requests(): void
    {
        Staff::factory()->create(['service_no' => 'FAST2', 'password' => 'secret1']);

        $token = $this->postJson('/api/v1/staff/login', ['service_no' => 'FAST2', 'password' => 'secret1'])
            ->assertOk()
            ->json('data.access_token');

        $this->withToken($token)->getJson('/api/v1/staff/user')->assertOk()->assertJsonPath('service_no', 'FAST2');
    }

    public function test_admin_login_writes_the_token_once_with_its_ip(): void
    {
        $user = User::factory()->create(['password' => 'secret1', 'status' => 'active']);

        $writes = $this->captureWriteQueries(function () use ($user): void {
            $this->postJson('/api/v1/user/login', ['email' => $user->email, 'password' => 'secret1'])->assertOk();
        });

        $tokenWrites = array_filter($writes, fn (string $sql): bool => str_contains($sql, 'personal_access_tokens'));
        $this->assertCount(1, $tokenWrites);
        $this->assertNotNull(PersonalAccessToken::query()->sole()->ip_address);
    }

    public function test_authenticated_requests_do_not_write_last_used_at(): void
    {
        $staff = Staff::factory()->create(['service_no' => 'FAST3', 'password' => 'secret1']);
        $token = $staff->createToken('test')->plainTextToken;

        $writes = $this->captureWriteQueries(function () use ($token): void {
            $this->withToken($token)->getJson('/api/v1/staff/user')->assertOk();
        });

        $this->assertSame([], array_values(array_filter($writes, fn (string $sql): bool => str_contains($sql, 'personal_access_tokens'))));
        $this->assertNull(PersonalAccessToken::query()->sole()->last_used_at);
    }

    public function test_last_used_at_can_be_switched_back_on(): void
    {
        config(['sanctum.last_used_at' => true]);
        $this->app->forgetInstance('auth');
        $this->app['auth']->forgetGuards();

        $staff = Staff::factory()->create();
        $token = $staff->createToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/v1/staff/user')->assertOk();

        $this->assertNotNull(PersonalAccessToken::query()->sole()->last_used_at);
    }

    public function test_password_hashed_at_an_old_cost_is_upgraded_on_login(): void
    {
        $staff = Staff::factory()->create(['service_no' => 'OLDHASH']);
        DB::table('staff')->where('id', $staff->id)->update(['password' => password_hash('secret1', PASSWORD_BCRYPT, ['cost' => 5])]);

        $this->postJson('/api/v1/staff/login', ['service_no' => 'OLDHASH', 'password' => 'secret1'])->assertOk();

        $newHash = $staff->fresh()->password;
        $this->assertFalse(Hash::needsRehash($newHash), 'Password should now use the configured cost.');
        $this->assertTrue(Hash::check('secret1', $newHash));
        $this->assertNotNull($staff->fresh()->last_login);
    }

    public function test_password_at_the_current_cost_is_left_alone(): void
    {
        $staff = Staff::factory()->create(['service_no' => 'CURRENT', 'password' => 'secret1']);
        $originalHash = $staff->fresh()->password;

        $this->postJson('/api/v1/staff/login', ['service_no' => 'CURRENT', 'password' => 'secret1'])->assertOk();

        $this->assertSame($originalHash, $staff->fresh()->password);
    }

    public function test_sanctum_acting_as_still_works_with_tracking_off(): void
    {
        Sanctum::actingAs(Staff::factory()->create());

        $this->getJson('/api/v1/staff/user')->assertOk();
    }
}
