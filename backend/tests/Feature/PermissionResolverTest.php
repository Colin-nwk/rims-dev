<?php

namespace Tests\Feature;

use App\Console\Commands\SyncPermissionsCommand;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use App\Services\PermissionResolver;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class PermissionResolverTest extends TestCase
{
    use RefreshDatabase;

    private function staffWithRole(Role $role): Staff
    {
        $staff = Staff::factory()->create(['status' => 1]);
        $staff->assignRole($role->id);

        return $staff;
    }

    public function test_role_assigned_directly_applies_immediately(): void
    {
        $permission = Permission::create(['name' => 'staff.view']);
        $role = Role::create(['name' => 'Viewer', 'slug' => 'viewer', 'scopeless' => true]);
        $role->permissions()->attach($permission->id);
        $staff = Staff::factory()->create(['status' => 1]);

        $this->assertFalse(Gate::forUser($staff)->allows('staff.view'));

        $staff->roles()->attach($role->id);

        $this->assertTrue(Gate::forUser($staff)->allows('staff.view'));

        $staff->roles()->detach($role->id);

        $this->assertFalse(Gate::forUser($staff)->allows('staff.view'));
    }

    public function test_deleting_a_role_revokes_its_permissions_immediately(): void
    {
        $permission = Permission::create(['name' => 'staff.view']);
        $role = Role::create(['name' => 'Viewer', 'slug' => 'viewer', 'scopeless' => true]);
        $role->permissions()->attach($permission->id);
        $staff = $this->staffWithRole($role);
        $this->assertTrue(Gate::forUser($staff)->allows('staff.view'));

        $role->delete();

        $this->assertFalse(Gate::forUser($staff)->allows('staff.view'));
    }

    public function test_a_permission_created_after_boot_is_recognised(): void
    {
        $role = Role::create(['name' => 'Viewer', 'slug' => 'viewer', 'scopeless' => true]);
        $staff = $this->staffWithRole($role);

        $this->assertFalse(Gate::forUser($staff)->allows('report.view'));

        $permission = Permission::create(['name' => 'report.view']);
        $role->permissions()->attach($permission->id);

        $this->assertTrue(Gate::forUser($staff)->allows('report.view'));
    }

    public function test_scoped_role_is_limited_to_its_scope(): void
    {
        $zone = \App\Models\Zone::factory()->create();
        $otherZone = \App\Models\Zone::factory()->create();
        $permission = Permission::create(['name' => 'staff.edit']);
        $role = Role::create(['name' => 'Zone officer', 'slug' => 'zone-officer', 'scopeless' => false, 'zone_id' => $zone->id]);
        $role->permissions()->attach($permission->id);
        $officer = $this->staffWithRole($role);

        $inZone = new class($zone->id)
        {
            public function __construct(private int $zoneId) {}

            public function getZoneId(): int
            {
                return $this->zoneId;
            }
        };
        $elsewhere = new class($otherZone->id)
        {
            public function __construct(private int $zoneId) {}

            public function getZoneId(): int
            {
                return $this->zoneId;
            }
        };

        $gate = Gate::forUser($officer);
        $this->assertTrue($gate->allows('staff.edit', $inZone));
        $this->assertFalse($gate->allows('staff.edit', $elsewhere));
        $this->assertFalse($gate->allows('staff.edit', 'a-plain-string'));
        $this->assertTrue($gate->allows('staff.edit'));
    }

    public function test_user_without_roles_has_no_permissions(): void
    {
        $staff = Staff::factory()->create(['status' => 1]);

        $this->assertSame([], app(PermissionResolver::class)->permissionNames($staff));
        $this->assertSame([], $staff->all_permissions);
    }

    public function test_unknown_permission_checks_are_logged_once(): void
    {
        $staff = Staff::factory()->create(['status' => 1]);

        Log::shouldReceive('warning')->once()->withArgs(fn ($message) => str_contains($message, 'unknown permission'));

        $gate = Gate::forUser($staff);
        $this->assertFalse($gate->allows('moon.base'));
        $this->assertFalse($gate->allows('moon.base'));
    }

    public function test_known_permissions_are_not_reported_as_unknown(): void
    {
        $staff = Staff::factory()->create(['status' => 1]);

        Log::shouldReceive('warning')->never();

        $this->assertFalse(Gate::forUser($staff)->allows('staff.view'));
    }

    public function test_sync_command_creates_permissions_and_grants_them_to_super_admin(): void
    {
        $superAdmin = Role::create(['name' => 'Super Administrator', 'slug' => 'super-admin', 'scopeless' => true]);
        Permission::create(['name' => 'legacy.thing']);

        $this->artisan('permissions:sync')->assertSuccessful();

        $this->assertSame(count(Permissions::names()), Permission::query()->whereIn('name', Permissions::names())->count());
        $this->assertSame(Permission::query()->count(), $superAdmin->permissions()->count());
        $this->assertDatabaseHas('permissions', ['name' => 'legacy.thing']);

        $this->artisan('permissions:sync --prune')->assertSuccessful();

        $this->assertDatabaseMissing('permissions', ['name' => 'legacy.thing']);
        $this->assertTrue(class_exists(SyncPermissionsCommand::class));
    }

    public function test_session_endpoint_returns_fresh_roles_and_permissions(): void
    {
        $permission = Permission::create(['name' => 'staff.view']);
        $role = Role::create(['name' => 'Viewer', 'slug' => 'viewer', 'scopeless' => true]);
        $staff = $this->staffWithRole($role);

        $this->actingAs($staff, 'sanctum')
            ->getJson('/api/v1/auth/session')
            ->assertOk()
            ->assertJsonPath('data.roles', ['viewer'])
            ->assertJsonPath('data.permissions', []);

        $role->permissions()->attach($permission->id);

        $this->actingAs($staff, 'sanctum')
            ->getJson('/api/v1/auth/session')
            ->assertOk()
            ->assertJsonPath('data.permissions', ['staff.view']);

        $admin = User::factory()->create();
        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/auth/session')
            ->assertOk()
            ->assertJsonPath('data.user.email', $admin->email);
    }

    public function test_session_endpoint_requires_authentication(): void
    {
        $this->getJson('/api/v1/auth/session')->assertUnauthorized();
    }
}
