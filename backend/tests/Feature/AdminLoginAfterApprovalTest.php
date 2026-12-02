<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\User;
use App\Services\ChangeRequestService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Admin users are created/updated through change requests. Whatever password an admin
 * sets must still work on the admin login page after the request is approved.
 */
class AdminLoginAfterApprovalTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['user.view', 'user.create', 'user.edit', 'user.delete'] as $ability) {
            \Illuminate\Support\Facades\Gate::define($ability, fn () => true);
        }
    }

    private function approveLatestRequest(User $approver): void
    {
        $request = ChangeRequest::query()->where('model_type', User::class)->latest('id')->firstOrFail();
        app(ChangeRequestService::class)->approve($request->id, $approver);
    }

    private function attemptLogin(string $email, string $password)
    {
        return $this->postJson('/api/v1/user/login', ['email' => $email, 'password' => $password]);
    }

    public function test_new_admin_can_log_in_after_creation_is_approved(): void
    {
        $admin = User::factory()->create();
        $this->actingAs($admin);

        $this->postJson('/api/v1/user/users', [
            'name' => 'New Admin',
            'email' => 'new.admin@example.com',
            'password' => 'secret1',
            'password_confirmation' => 'secret1',
        ])->assertStatus(201);

        $this->approveLatestRequest($admin);

        $this->attemptLogin('new.admin@example.com', 'secret1')->assertOk();
    }

    public function test_admin_can_log_in_with_new_password_after_update_is_approved(): void
    {
        $admin = User::factory()->create();
        $user = User::factory()->create(['email' => 'david@example.com', 'password' => 'oldpass1']);
        $this->actingAs($admin);

        $this->putJson("/api/v1/user/users/{$user->id}", [
            'name' => 'David',
            'password' => 'newpass1',
            'password_confirmation' => 'newpass1',
        ])->assertOk();

        $this->approveLatestRequest($admin);

        $this->attemptLogin('david@example.com', 'newpass1')->assertOk();
        $this->attemptLogin('david@example.com', 'oldpass1')->assertStatus(422);
    }

    public function test_updating_other_fields_keeps_the_existing_password(): void
    {
        $admin = User::factory()->create();
        $user = User::factory()->create(['email' => 'keep@example.com', 'password' => 'keeppass1']);
        $this->actingAs($admin);

        $this->putJson("/api/v1/user/users/{$user->id}", ['name' => 'Renamed'])->assertOk();
        $this->approveLatestRequest($admin);

        $this->attemptLogin('keep@example.com', 'keeppass1')->assertOk();
    }

    public function test_change_requests_never_store_a_plain_text_password(): void
    {
        $this->actingAs(User::factory()->create());

        $this->postJson('/api/v1/user/users', [
            'name' => 'Hidden Pass',
            'email' => 'hidden@example.com',
            'password' => 'plaintext1',
            'password_confirmation' => 'plaintext1',
        ])->assertStatus(201);

        $stored = ChangeRequest::query()->where('model_type', User::class)->latest('id')->firstOrFail()->data;

        $this->assertStringNotContainsString('plaintext1', json_encode($stored));
        $this->assertArrayNotHasKey('password_confirmation', $stored);
    }

    public function test_repair_migration_restores_passwords_that_were_hashed_twice(): void
    {
        $broken = User::factory()->create(['email' => 'broken@example.com']);
        $untouched = User::factory()->create(['email' => 'fine@example.com', 'password' => 'fine-pass']);

        $intended = \Illuminate\Support\Facades\Hash::make('typed-pass');
        \Illuminate\Support\Facades\DB::table('users')->where('id', $broken->id)->update([
            'password' => \Illuminate\Support\Facades\Hash::make($intended),
        ]);

        foreach ([$broken, $untouched] as $user) {
            ChangeRequest::create([
                'model_type' => User::class,
                'model_id' => $user->id,
                'type' => 'UPDATE',
                'status' => 'APPROVED',
                'data' => ['password' => $user->is($broken) ? $intended : \Illuminate\Support\Facades\Hash::make('something-else')],
            ]);
        }

        $this->attemptLogin('broken@example.com', 'typed-pass')->assertStatus(422);

        (require database_path('migrations/2026_12_02_120000_repair_double_hashed_admin_passwords.php'))->up();

        $this->attemptLogin('broken@example.com', 'typed-pass')->assertOk();
        $this->attemptLogin('fine@example.com', 'fine-pass')->assertOk();
    }
}
