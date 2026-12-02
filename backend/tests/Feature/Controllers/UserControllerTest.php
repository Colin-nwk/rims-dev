<?php

namespace Tests\Feature\Controllers;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UserControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['user.view', 'user.create', 'user.delete'] as $ability) {
            \Illuminate\Support\Facades\Gate::define($ability, fn () => true);
        }
    }

    public function test_unauthenticated_user_cannot_access_user_routes()
    {
        $response = $this->postJson('/api/v1/user/users', []);
        $response->assertStatus(401);
    }

    public function test_validation_fails_for_incomplete_data()
    {
        $admin = User::factory()->create();

        $response = $this->actingAs($admin)->postJson('/api/v1/user/users', [
            'name' => 'John',
            // Missing email, password
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email', 'password']);
    }

    public function test_store_creates_change_request()
    {
        $admin = User::factory()->create();
        $this->actingAs($admin);

        $data = [
            'name' => 'New User',
            'email' => 'new@test.com',
            'password' => 'password',
            'password_confirmation' => 'password',
        ];

        $response = $this->postJson('/api/v1/user/users', $data);

        $response->assertStatus(201)
            ->assertJsonPath('data.status', 'PENDING')
            ->assertJsonPath('data.model_type', 'App\Models\User')
            ->assertJsonPath('data.type', 'CREATE');

        $this->assertDatabaseHas('change_requests', [
            'type' => 'CREATE',
            'model_type' => 'App\Models\User',
            'status' => 'PENDING',
        ]);

        $this->assertDatabaseMissing('users', ['email' => 'new@test.com']);
    }

    public function test_store_accepts_five_character_lowercase_password_but_rejects_four()
    {
        $this->actingAs(User::factory()->create());

        $this->postJson('/api/v1/user/users', [
            'name' => 'Short Pass',
            'email' => 'abcd@test.com',
            'password' => 'abcd',
            'password_confirmation' => 'abcd',
        ])->assertStatus(422)->assertJsonValidationErrors(['password']);

        $this->postJson('/api/v1/user/users', [
            'name' => 'Short Pass',
            'email' => 'abcde@test.com',
            'password' => 'abcde',
            'password_confirmation' => 'abcde',
        ])->assertStatus(201);
    }

    public function test_update_creates_change_request()
    {
        $admin = User::factory()->create();
        $this->actingAs($admin);
        \Illuminate\Support\Facades\Gate::define('user.edit', fn () => true);

        $user = User::factory()->create(['email' => 'old@test.com', 'name' => 'Old Name']);

        $data = [
            'name' => 'Updated Name',
        ];

        $response = $this->putJson("/api/v1/user/users/{$user->id}", $data);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', 'PENDING')
            ->assertJsonPath('data.type', 'UPDATE');

        $this->assertDatabaseHas('change_requests', [
            'model_id' => $user->id,
            'type' => 'UPDATE',
            'status' => 'PENDING',
        ]);

        // Ensure user is NOT updated yet
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'Old Name']);
    }

    public function test_assign_role()
    {
        $admin = User::factory()->create();
        $this->actingAs($admin);

        $user = User::factory()->create();
        $role = \App\Models\Role::create(['name' => 'Tester', 'slug' => 'tester']);

        // Without permission
        $this->postJson("/api/v1/user/users/{$user->id}/roles", ['role_id' => $role->id])->assertStatus(403);

        // With permission
        \Illuminate\Support\Facades\Gate::define('user.edit', fn () => true);

        $response = $this->postJson("/api/v1/user/users/{$user->id}/roles", ['role_id' => $role->id]);
        $response->assertStatus(200);

        $this->assertTrue($user->fresh()->hasRole('tester'));
    }

    public function test_remove_role()
    {
        $admin = User::factory()->create();
        $this->actingAs($admin);

        $user = User::factory()->create();
        $role = \App\Models\Role::create(['name' => 'Tester', 'slug' => 'tester']);
        $user->roles()->attach($role);

        // Without permission
        $this->deleteJson("/api/v1/user/users/{$user->id}/roles/{$role->id}")->assertStatus(403);

        // With permission
        \Illuminate\Support\Facades\Gate::define('user.edit', fn () => true);

        $response = $this->deleteJson("/api/v1/user/users/{$user->id}/roles/{$role->id}");
        $response->assertStatus(200);

        $this->assertFalse($user->fresh()->hasRole('tester'));
    }
}
