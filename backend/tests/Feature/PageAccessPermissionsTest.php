<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * The admin users and statistics pages are hidden in the UI without the matching view
 * permission, so their APIs must refuse accounts that lack it.
 */
class PageAccessPermissionsTest extends TestCase
{
    use RefreshDatabase;

    /** @param  list<string>  $permissions */
    private function staffWith(array $permissions): Staff
    {
        $role = Role::create(['name' => 'Limited', 'slug' => 'limited-'.Str::random(6), 'scopeless' => true]);
        $role->permissions()->sync(
            collect($permissions)->map(fn (string $name) => Permission::firstOrCreate(['name' => $name])->id)->all()
        );

        $staff = Staff::factory()->create(['status' => 1]);
        $staff->assignRole($role->id);
        (new AppServiceProvider($this->app))->boot();

        return $staff;
    }

    public function test_user_endpoints_require_user_permissions(): void
    {
        $target = User::factory()->create();
        $noAccess = $this->staffWith(['staff.view']);

        $this->actingAs($noAccess, 'sanctum');
        $this->getJson('/api/v1/user/users')->assertForbidden();
        $this->getJson("/api/v1/user/users/{$target->id}")->assertForbidden();
        $this->postJson('/api/v1/user/users', ['name' => 'X', 'email' => 'x@example.com', 'password' => 'abcde', 'password_confirmation' => 'abcde'])->assertForbidden();
        $this->putJson("/api/v1/user/users/{$target->id}", ['name' => 'Renamed'])->assertForbidden();
        $this->deleteJson("/api/v1/user/users/{$target->id}")->assertForbidden();
        $this->assertDatabaseHas('users', ['id' => $target->id]);
    }

    public function test_user_view_permission_allows_listing_users(): void
    {
        $viewer = $this->staffWith(['user.view']);

        $this->actingAs($viewer, 'sanctum')->getJson('/api/v1/user/users')->assertOk();
    }

    public function test_statistics_require_staff_view_permission(): void
    {
        $this->actingAs($this->staffWith(['complaint.view']), 'sanctum')
            ->getJson('/api/v1/statistics')->assertForbidden();

        $this->actingAs($this->staffWith(['staff.view']), 'sanctum')
            ->getJson('/api/v1/statistics')->assertOk();
    }
}
