<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

/**
 * Permissions and roles are read fresh from the database. Changing which permissions a
 * role has must take effect immediately instead of leaving the user with 403s.
 */
class RolePermissionChangesTest extends TestCase
{
    use RefreshDatabase;

    private Staff $subject;

    private Role $role;

    private Permission $permission;

    protected function setUp(): void
    {
        parent::setUp();

        $this->permission = Permission::create(['name' => 'staff.view']);
        Permission::create(['name' => 'role.edit']);

        // Staff members get no automatic role (factory users are super admins).
        $this->role = Role::create(['name' => 'Records Officer', 'slug' => 'records-officer', 'scopeless' => true]);
        $this->subject = Staff::factory()->create();
        $this->subject->assignRole($this->role->id);

        (new AppServiceProvider($this->app))->boot();
    }

    private function canViewStaff(): bool
    {
        return Gate::forUser($this->subject)->allows('staff.view');
    }

    public function test_permission_attached_to_a_role_applies_immediately(): void
    {
        $this->assertFalse($this->canViewStaff());

        $this->role->permissions()->attach($this->permission->id);

        $this->assertTrue($this->canViewStaff());
    }

    public function test_permissions_synced_to_a_role_apply_immediately(): void
    {
        $this->assertFalse($this->canViewStaff());

        $this->role->permissions()->sync([$this->permission->id]);

        $this->assertTrue($this->canViewStaff());
    }

    public function test_permission_detached_from_a_role_is_revoked_immediately(): void
    {
        $this->role->permissions()->sync([$this->permission->id]);
        $this->assertTrue($this->canViewStaff());

        $this->role->permissions()->detach($this->permission->id);

        $this->assertFalse($this->canViewStaff());
    }

    public function test_permissions_given_through_the_roles_api_apply_immediately(): void
    {
        $admin = User::factory()->create();
        $this->assertFalse($this->canViewStaff());

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/v1/roles/{$this->role->id}/permissions/sync", ['permissions' => [$this->permission->id]])
            ->assertOk();

        $this->assertTrue($this->canViewStaff());

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/v1/roles/{$this->role->id}/permissions/detach", ['permission_id' => $this->permission->id])
            ->assertOk();

        $this->assertFalse($this->canViewStaff());
    }
}
