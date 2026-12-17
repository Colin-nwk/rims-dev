<?php

namespace App\Services;

use App\Models\Role;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;

/**
 * Works out what a user may do straight from the database (roles and their permissions).
 *
 * Nothing is cached across requests, so a role change applies on the very next request. The
 * result is only remembered for the current request and is cleared whenever roles,
 * permissions or role assignments change.
 */
class PermissionResolver
{
    /** @var array<string, Collection<int, Role>> */
    private array $roles = [];

    /** @var array<string, true> */
    private array $warned = [];

    public function flush(): void
    {
        $this->roles = [];
    }

    /**
     * The user's roles with their permissions loaded.
     *
     * @return Collection<int, Role>
     */
    public function rolesFor(Model $user): Collection
    {
        $key = get_class($user).':'.$user->getKey();

        return $this->roles[$key] ??= method_exists($user, 'roles')
            ? $user->roles()->with('permissions:id,name')->get()
            : collect();
    }

    /**
     * @return list<string>
     */
    public function permissionNames(Model $user): array
    {
        return $this->rolesFor($user)
            ->flatMap(fn (Role $role) => $role->permissions->pluck('name'))
            ->unique()
            ->values()
            ->all();
    }

    /**
     * Roles of the user that grant the given permission.
     *
     * @return Collection<int, Role>
     */
    public function rolesGranting(Model $user, string $ability): Collection
    {
        return $this->rolesFor($user)->filter(
            fn (Role $role) => $role->permissions->contains('name', $ability)
        )->values();
    }

    /**
     * Gate decision for a permission: true when granted, otherwise null so that explicitly
     * defined gates still get their say and everything else is denied.
     */
    public function authorize(?Model $user, string $ability, mixed $target = null): ?bool
    {
        if (! $user) {
            return null;
        }

        try {
            $roles = $this->rolesGranting($user, $ability);

            if ($roles->isEmpty()) {
                $this->warnIfUnknown($user, $ability);

                return null;
            }

            foreach ($roles as $role) {
                if ($role->scopeless) {
                    return true;
                }

                // Without a target the controller or query is expected to scope the data.
                if ($target === null) {
                    return true;
                }

                if (is_object($target) && $this->matchesScope($role, $target)) {
                    return true;
                }
            }

            return null;
        } catch (\Throwable $e) {
            Log::error('Authorization error', [
                'user_id' => $user->getKey(),
                'ability' => $ability,
                'error' => $e->getMessage(),
            ]);

            return null; // fail securely
        }
    }

    private function matchesScope(Role $role, object $target): bool
    {
        $scopeId = function (string $method) use ($target): ?int {
            if (! method_exists($target, $method)) {
                return null;
            }

            try {
                $value = $target->{$method}();

                return is_numeric($value) ? (int) $value : null;
            } catch (\Throwable $e) {
                Log::error('Error getting scope ID', ['object' => get_class($target), 'method' => $method, 'error' => $e->getMessage()]);

                return null;
            }
        };

        foreach (['prison_id' => 'getPrisonId', 'state_id' => 'getStateId', 'zone_id' => 'getZoneId'] as $column => $method) {
            $roleScope = $role->{$column};
            if ($roleScope && ($targetScope = $scopeId($method)) && (int) $roleScope === $targetScope) {
                return true;
            }
        }

        return false;
    }

    /**
     * A check for a permission-looking name that is neither in the permission list nor a
     * defined gate is almost always a typo, which would otherwise show up only as a 403.
     */
    private function warnIfUnknown(Model $user, string $ability): void
    {
        if (isset($this->warned[$ability]) || ! preg_match('/^[a-z_-]+\.[a-z_]+$/', $ability)) {
            return;
        }

        if (Permissions::exists($ability) || Gate::has($ability)) {
            return;
        }

        $this->warned[$ability] = true;
        Log::warning('Authorization check for an unknown permission', [
            'ability' => $ability,
            'user_id' => $user->getKey(),
            'hint' => 'Add it to App\\Support\\Permissions and run php artisan permissions:sync',
        ]);
    }
}
