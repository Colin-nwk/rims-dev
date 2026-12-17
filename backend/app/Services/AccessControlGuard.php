<?php

namespace App\Services;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\ValidationException;

/**
 * Stops administrators from widening their own access, and from removing the last
 * account that can still manage access.
 *
 * Super administrators (the system-managed `super-admin` role) may do anything except
 * change the super-admin role itself. Everyone else may only hand out access they hold.
 */
class AccessControlGuard
{
    public const SUPER_ADMIN_SLUG = 'super-admin';

    public function __construct(private readonly PermissionResolver $resolver) {}

    public function isSuperAdmin(Model $actor): bool
    {
        return $this->resolver->rolesFor($actor)->contains('slug', self::SUPER_ADMIN_SLUG);
    }

    /**
     * Role changes on your own account would let you grant yourself access.
     *
     * @throws AuthorizationException
     */
    public function ensureNotSelf(Model $actor, Model $target, string $message): void
    {
        if ($actor->is($target)) {
            throw new AuthorizationException($message);
        }
    }

    /**
     * Assigning a role hands out all of its permissions.
     *
     * @throws AuthorizationException
     */
    public function ensureCanAssignRole(Model $actor, Role $role): void
    {
        if ($this->isSuperAdmin($actor)) {
            return;
        }

        if ($role->slug === self::SUPER_ADMIN_SLUG) {
            throw new AuthorizationException('Only a super administrator can assign the Super Administrator role.');
        }

        $this->ensureHoldsPermissions($actor, $role->permissions()->pluck('permissions.name')->all(), 'assign this role');
    }

    /**
     * The super-admin role is kept in step with the permission list by `permissions:sync`;
     * a role you hold yourself must be changed by someone else.
     *
     * @throws AuthorizationException
     */
    public function ensureCanChangeRole(Model $actor, Role $role): void
    {
        if ($role->slug === self::SUPER_ADMIN_SLUG) {
            throw new AuthorizationException('The Super Administrator role is managed by the system and cannot be changed here.');
        }

        if ($this->isSuperAdmin($actor)) {
            return;
        }

        if ($this->resolver->rolesFor($actor)->contains('id', $role->getKey())) {
            throw new AuthorizationException('You cannot change a role you hold. Ask another administrator.');
        }
    }

    /**
     * @param  array<int, int|string>  $permissionIds
     *
     * @throws AuthorizationException
     */
    public function ensureCanGrantPermissions(Model $actor, array $permissionIds): void
    {
        if ($permissionIds === [] || $this->isSuperAdmin($actor)) {
            return;
        }

        $names = Permission::query()->whereKey($permissionIds)->pluck('name')->all();
        $this->ensureHoldsPermissions($actor, $names, 'grant these permissions');
    }

    /**
     * Full access (no zone, state or custodial center limit) can only be handed out by
     * someone who has it.
     *
     * @throws AuthorizationException
     */
    public function ensureCanGrantFullAccess(Model $actor, bool $scopeless): void
    {
        if ($scopeless && ! $this->resolver->rolesFor($actor)->contains('scopeless', true)) {
            throw new AuthorizationException('Only an administrator with full access can give a role full access.');
        }
    }

    /**
     * Keep at least one active super administrator, or nobody could manage access again.
     *
     * @throws ValidationException
     */
    public function ensureNotLastSuperAdmin(User $user, string $field, string $action): void
    {
        $superAdminRoleId = Role::query()->where('slug', self::SUPER_ADMIN_SLUG)->value('id');
        if ($superAdminRoleId === null || ! $user->roles()->whereKey($superAdminRoleId)->exists()) {
            return;
        }

        $others = User::query()
            ->whereKeyNot($user->getKey())
            ->where('status', User::STATUS_ACTIVE)
            ->whereHas('roles', fn ($roles) => $roles->whereKey($superAdminRoleId))
            ->exists();

        if (! $others) {
            throw ValidationException::withMessages([
                $field => ["You cannot {$action} the last active super administrator. Give another account the Super Administrator role first."],
            ]);
        }
    }

    /**
     * @param  array<int, string>  $required
     *
     * @throws AuthorizationException
     */
    private function ensureHoldsPermissions(Model $actor, array $required, string $action): void
    {
        $missing = array_values(array_diff($required, $this->resolver->permissionNames($actor)));
        if ($missing === []) {
            return;
        }

        $sample = implode(', ', array_slice($missing, 0, 5)).(count($missing) > 5 ? ', …' : '');

        throw new AuthorizationException("You can only {$action} if you already have every permission involved. Missing: {$sample}.");
    }
}
