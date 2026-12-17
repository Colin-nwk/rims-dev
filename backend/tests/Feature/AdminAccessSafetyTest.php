<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Permission;
use App\Models\Prison;
use App\Models\Role;
use App\Models\State;
use App\Models\User;
use App\Models\Zone;
use App\Providers\AppServiceProvider;
use App\Services\ChangeRequestService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Admins must not be able to widen their own access, and the system must always keep one
 * account that can manage access.
 */
class AdminAccessSafetyTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<string, Permission> */
    private array $permissions = [];

    private User $superAdmin;

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['user.view', 'user.edit', 'user.delete', 'role.view', 'role.create', 'role.edit', 'role.delete', 'staff.view', 'staff.delete'] as $name) {
            $this->permissions[$name] = Permission::create(['name' => $name]);
        }

        // Factory users hold the super-admin role with every permission that exists now.
        $this->superAdmin = User::factory()->create();
        (new AppServiceProvider($this->app))->boot();
    }

    /**
     * An admin with a limited, scopeless role holding only the given permissions.
     *
     * @param  array<int, string>  $permissionNames
     */
    private function limitedAdmin(array $permissionNames): User
    {
        $role = Role::create(['name' => 'Limited '.uniqid(), 'slug' => 'limited-'.uniqid(), 'scopeless' => true]);
        $role->permissions()->sync(collect($permissionNames)->map(fn (string $name) => $this->permissions[$name]->id));

        $user = User::factory()->create();
        $user->roles()->sync([$role->id]);

        return $user;
    }

    public function test_admin_cannot_change_their_own_roles(): void
    {
        $role = Role::create(['name' => 'Viewer', 'slug' => 'viewer', 'scopeless' => true]);

        $this->actingAs($this->superAdmin)
            ->postJson("/api/v1/user/users/{$this->superAdmin->id}/roles", ['role_id' => $role->id])
            ->assertForbidden()
            ->assertJsonPath('message', 'You cannot change your own roles. Ask another administrator.');
    }

    public function test_limited_admin_can_only_assign_roles_within_their_own_permissions(): void
    {
        $actor = $this->limitedAdmin(['user.view', 'user.edit', 'staff.view']);
        $target = User::factory()->create();
        $target->roles()->detach();

        $wider = Role::create(['name' => 'Deleter', 'slug' => 'deleter', 'scopeless' => true]);
        $wider->permissions()->sync([$this->permissions['staff.delete']->id]);
        $narrower = Role::create(['name' => 'Reader', 'slug' => 'reader', 'scopeless' => true]);
        $narrower->permissions()->sync([$this->permissions['staff.view']->id]);

        $this->actingAs($actor)->postJson("/api/v1/user/users/{$target->id}/roles", ['role_id' => $wider->id])->assertForbidden();
        $this->actingAs($actor)->postJson("/api/v1/user/users/{$target->id}/roles", ['role_id' => Role::where('slug', 'super-admin')->value('id')])->assertForbidden();
        $this->actingAs($actor)->postJson("/api/v1/user/users/{$target->id}/roles", ['role_id' => $narrower->id])->assertOk();

        $this->assertTrue($target->fresh()->hasRole('reader'));
        $this->assertFalse($target->fresh()->hasRole('deleter'));
    }

    public function test_limited_admin_cannot_grant_permissions_they_lack_or_edit_a_role_they_hold(): void
    {
        $actor = $this->limitedAdmin(['role.view', 'role.edit', 'staff.view']);
        $other = Role::create(['name' => 'Other', 'slug' => 'other', 'scopeless' => true]);

        $this->actingAs($actor)
            ->postJson("/api/v1/roles/{$other->id}/permissions/sync", ['permissions' => [$this->permissions['staff.delete']->id]])
            ->assertForbidden();
        $this->actingAs($actor)
            ->postJson("/api/v1/roles/{$other->id}/permissions/sync", ['permissions' => [$this->permissions['staff.view']->id]])
            ->assertOk();

        $ownRole = $actor->roles()->first();
        $this->actingAs($actor)
            ->postJson("/api/v1/roles/{$ownRole->id}/permissions/attach", ['permission_id' => $this->permissions['staff.view']->id])
            ->assertForbidden();
    }

    public function test_super_admin_role_cannot_be_changed_or_deleted_through_the_api(): void
    {
        $superRole = Role::where('slug', 'super-admin')->firstOrFail();

        $this->actingAs($this->superAdmin)->deleteJson("/api/v1/roles/{$superRole->id}")->assertForbidden();
        $this->actingAs($this->superAdmin)->postJson("/api/v1/roles/{$superRole->id}/permissions/sync", ['permissions' => []])->assertForbidden();
        $this->assertDatabaseHas('roles', ['id' => $superRole->id]);
    }

    public function test_last_active_super_admin_cannot_be_deleted_or_deactivated(): void
    {
        $actor = $this->limitedAdmin(['user.view', 'user.edit', 'user.delete']);

        $this->actingAs($actor)->deleteJson("/api/v1/user/users/{$this->superAdmin->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('user');
        $this->actingAs($actor)->putJson("/api/v1/user/users/{$this->superAdmin->id}", ['status' => 'inactive'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('status');

        // With a second super admin the request is accepted (for approval).
        User::factory()->create();
        $this->actingAs($actor)->deleteJson("/api/v1/user/users/{$this->superAdmin->id}")->assertStatus(202);
    }

    public function test_admin_cannot_delete_their_own_account(): void
    {
        User::factory()->create();

        $this->actingAs($this->superAdmin)->deleteJson("/api/v1/user/users/{$this->superAdmin->id}")->assertForbidden();
    }

    public function test_user_deletion_needs_approval_and_removes_roles_and_tokens(): void
    {
        $target = User::factory()->create();
        $target->createToken('test');

        $response = $this->actingAs($this->superAdmin)->deleteJson("/api/v1/user/users/{$target->id}")
            ->assertStatus(202)
            ->assertJsonPath('data.type', 'DELETE');
        $this->assertDatabaseHas('users', ['id' => $target->id]);

        // A second request while one is pending is refused.
        $this->actingAs($this->superAdmin)->deleteJson("/api/v1/user/users/{$target->id}")->assertStatus(409);

        app(ChangeRequestService::class)->approve($response->json('data.id'), $this->superAdmin);

        $this->assertDatabaseMissing('users', ['id' => $target->id]);
        $this->assertDatabaseMissing('model_has_roles', ['model_type' => User::class, 'model_id' => $target->id]);
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_type' => User::class, 'tokenable_id' => $target->id]);
        $this->assertSame('APPROVED', ChangeRequest::find($response->json('data.id'))->status);
    }

    public function test_role_permissions_can_be_emptied(): void
    {
        $role = Role::create(['name' => 'Emptied', 'slug' => 'emptied', 'scopeless' => true]);
        $role->permissions()->sync([$this->permissions['staff.view']->id]);

        $this->actingAs($this->superAdmin)
            ->postJson("/api/v1/roles/{$role->id}/permissions/sync", ['permissions' => []])
            ->assertOk()
            ->assertJsonCount(0, 'data.permissions');
    }

    public function test_role_keeps_only_its_most_specific_scope(): void
    {
        $zone = Zone::factory()->create();
        $state = State::factory()->create(['zone_id' => $zone->id]);
        $prison = Prison::factory()->create(['state_id' => $state->id]);

        $this->actingAs($this->superAdmin)->postJson('/api/v1/roles', [
            'name' => 'Prison Officer', 'slug' => 'prison-officer',
            'zone_id' => $zone->id, 'state_id' => $state->id, 'prison_id' => $prison->id,
        ])->assertCreated()
            ->assertJsonPath('data.prison.name', $prison->prison_name)
            ->assertJsonPath('data.users_count', 0);
        $this->assertDatabaseHas('roles', ['slug' => 'prison-officer', 'prison_id' => $prison->id, 'state_id' => null, 'zone_id' => null]);

        $this->actingAs($this->superAdmin)->postJson('/api/v1/roles', [
            'name' => 'Full', 'slug' => 'full', 'scopeless' => true, 'zone_id' => $zone->id,
        ])->assertCreated();
        $this->assertDatabaseHas('roles', ['slug' => 'full', 'zone_id' => null]);

        // A limited role with no place (own records only, like the staff self-service role) is allowed.
        $this->actingAs($this->superAdmin)->postJson('/api/v1/roles', ['name' => 'Own Records', 'slug' => 'own-records'])
            ->assertCreated();
        $this->assertDatabaseHas('roles', ['slug' => 'own-records', 'scopeless' => false, 'prison_id' => null, 'state_id' => null, 'zone_id' => null]);
    }

    public function test_user_list_filters_by_status_counts_every_page_and_caps_page_size(): void
    {
        User::factory()->count(2)->create(['status' => 'inactive']);
        User::factory()->create(['status' => 'suspended']);

        $this->actingAs($this->superAdmin)->getJson('/api/v1/user/users?status=inactive')
            ->assertOk()
            ->assertJsonPath('data.total', 2)
            ->assertJsonPath('data.data.0.status', 'inactive')
            ->assertJsonPath('meta.status_counts.active', 1)
            ->assertJsonPath('meta.status_counts.inactive', 2)
            ->assertJsonPath('meta.status_counts.suspended', 1);

        $this->actingAs($this->superAdmin)->getJson('/api/v1/user/users?per_page=1000')
            ->assertOk()
            ->assertJsonPath('data.per_page', 100);
    }
}
