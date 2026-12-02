<?php

namespace App\Traits;

use App\Models\ModelHasRole;
use App\Models\Role;
use App\Services\PermissionResolver;
use Illuminate\Database\Eloquent\Relations\MorphToMany;

trait HasRolesTrait
{
    /**
     * The roles that belong to the user/staff.
     */
    public function roles(): MorphToMany
    {
        return $this->morphToMany(Role::class, 'model', 'model_has_roles')->using(ModelHasRole::class);
    }

    /**
     * Check if the user has a specific role.
     */
    public function hasRole(string $slug): bool
    {
        return $this->roles->contains('slug', $slug);
    }

    /**
     * Check if the user has any of the given roles.
     */
    public function hasAnyRole(array $slugs): bool
    {
        return $this->roles->whereIn('slug', $slugs)->isNotEmpty();
    }

    /**
     * Get all permissions as a flat array of strings.
     *
     * @return list<string>
     */
    public function getAllPermissionsAttribute(): array
    {
        return app(PermissionResolver::class)->permissionNames($this);
    }

    /**
     * Assign a role to the user/staff.
     */
    public function assignRole(int $roleId): void
    {
        $this->roles()->syncWithoutDetaching([$roleId]);
        $this->unsetRelation('roles');
        app(PermissionResolver::class)->flush();
    }

    /**
     * Remove a role from the user/staff.
     */
    public function removeRole(int $roleId): void
    {
        $this->roles()->detach($roleId);
        $this->unsetRelation('roles');
        app(PermissionResolver::class)->flush();
    }
}
