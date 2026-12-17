<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AdminChangePasswordTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_change_their_own_password(): void
    {
        $admin = User::factory()->create(['password' => 'old-secret']);
        // Any administrator may change their own password, whatever their roles
        $admin->roles()->detach();
        $this->actingAs($admin, 'sanctum');

        $this->postJson('/api/v1/user/change-password', [
            'current_password' => 'old-secret',
            'password' => 'new-secret',
            'password_confirmation' => 'new-secret',
        ])->assertOk();

        $this->assertTrue(Hash::check('new-secret', $admin->fresh()->password));
    }

    public function test_wrong_current_password_mismatch_and_reuse_are_rejected(): void
    {
        $admin = User::factory()->create(['password' => 'old-secret']);
        $this->actingAs($admin, 'sanctum');

        $this->postJson('/api/v1/user/change-password', [
            'current_password' => 'not-it',
            'password' => 'new-secret',
            'password_confirmation' => 'new-secret',
        ])->assertStatus(422)->assertJsonValidationErrors(['current_password']);

        $this->postJson('/api/v1/user/change-password', [
            'current_password' => 'old-secret',
            'password' => 'new-secret',
            'password_confirmation' => 'different',
        ])->assertStatus(422)->assertJsonValidationErrors(['password']);

        $this->postJson('/api/v1/user/change-password', [
            'current_password' => 'old-secret',
            'password' => 'old-secret',
            'password_confirmation' => 'old-secret',
        ])->assertStatus(422)->assertJsonValidationErrors(['password']);

        $this->assertTrue(Hash::check('old-secret', $admin->fresh()->password));
    }

    public function test_staff_cannot_use_the_admin_endpoint(): void
    {
        $staff = Staff::factory()->create(['password' => Hash::make('staff-secret')]);
        $this->actingAs($staff, 'sanctum');

        $this->postJson('/api/v1/user/change-password', [
            'current_password' => 'staff-secret',
            'password' => 'new-secret',
            'password_confirmation' => 'new-secret',
        ])->assertForbidden();
    }
}
