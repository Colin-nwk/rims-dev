<?php

namespace App\Support;

use App\Models\Permission;
use App\Models\Role;

/**
 * Single source of truth for permission names.
 *
 * Controllers, route middleware, the seeders and the frontend all use these names. A test
 * fails when code checks a permission that is not listed here, and `permissions:sync`
 * (run on every deploy) makes the database match this list.
 */
final class Permissions
{
    /**
     * @return list<array{name: string, description: string, group: string}>
     */
    public static function all(): array
    {
        $definitions = [
            'staff' => [
                'view' => 'View staff details',
                'create' => 'Create new staff records',
                'edit' => 'Edit existing staff records',
                'delete' => 'Delete staff records',
                'export_sensitive' => 'Include NIN, BVN, bank, pension and next-of-kin details in staff exports',
            ],
            'staff-education' => [
                'view' => 'View education records',
                'create' => 'Create education records',
                'edit' => 'Edit education records',
                'delete' => 'Delete education records',
            ],
            'staff-document' => [
                'view' => 'View staff documents',
                'create' => 'Create staff documents',
                'edit' => 'Edit staff documents',
                'delete' => 'Delete staff documents',
                'verify' => 'Verify or reject staff documents',
            ],
            'staff-posting' => [
                'view' => 'View staff postings',
                'create' => 'Create staff postings',
                'edit' => 'Edit staff postings',
                'delete' => 'Delete staff postings',
            ],
            'user' => [
                'view' => 'View system users',
                'create' => 'Create new system users',
                'edit' => 'Edit system users',
                'delete' => 'Delete system users',
            ],
            'complaint' => [
                'view' => 'View complaints',
                'create' => 'Create complaints',
                'reply' => 'Reply to complaints',
                'resolve' => 'Resolve complaints',
                'delete' => 'Delete complaints',
            ],
            'change_request' => [
                'view' => 'View change requests',
                'view_all' => 'View all change requests',
                'approve' => 'Approve change requests',
                'reject' => 'Reject change requests',
            ],
            'role' => [
                'view' => 'View roles',
                'create' => 'Create roles',
                'edit' => 'Edit roles',
                'delete' => 'Delete roles',
            ],
            'report' => [
                'view' => 'View system reports',
            ],
            'generic' => [
                'create' => 'Create generic data (states, zones, ranks, etc)',
                'edit' => 'Edit generic data (states, zones, ranks, etc)',
                'delete' => 'Delete generic data (states, zones, ranks, etc)',
            ],
        ];

        $permissions = [];
        foreach ($definitions as $group => $actions) {
            foreach ($actions as $action => $description) {
                $permissions[] = ['name' => "{$group}.{$action}", 'description' => $description, 'group' => $group];
            }
        }

        return $permissions;
    }

    /**
     * @return list<string>
     */
    public static function names(): array
    {
        return array_column(self::all(), 'name');
    }

    /**
     * Permissions in the list above that are missing from the database (so nobody can be granted
     * them) and a super-admin role that lacks some permission.
     *
     * @return list<string>
     */
    public static function drift(): array
    {
        $missing = array_values(array_diff(self::names(), Permission::query()->pluck('name')->all()));

        $superAdmin = Role::query()->where('slug', 'super-admin')->first();
        if ($superAdmin) {
            $granted = $superAdmin->permissions()->pluck('permissions.name')->all();
            $missing = [...$missing, ...array_diff(self::names(), $granted)];
        }

        return array_values(array_unique($missing));
    }

    public static function exists(string $name): bool
    {
        return in_array($name, self::names(), true);
    }

    /**
     * Make the database match the list above and give the super-admin role every permission.
     *
     * @return array{created: list<string>, updated: int, unknown: list<string>}
     */
    public static function sync(): array
    {
        $created = [];
        $updated = 0;

        foreach (self::all() as $definition) {
            $permission = Permission::query()->firstOrNew(['name' => $definition['name']]);
            $isNew = ! $permission->exists;

            $permission->fill(['description' => $definition['description'], 'group' => $definition['group']]);

            if ($isNew) {
                $created[] = $definition['name'];
            } elseif ($permission->isDirty()) {
                $updated++;
            }

            $permission->save();
        }

        $superAdmin = Role::query()->where('slug', 'super-admin')->first();
        $superAdmin?->permissions()->syncWithoutDetaching(Permission::query()->pluck('id')->all());

        return [
            'created' => $created,
            'updated' => $updated,
            'unknown' => Permission::query()->whereNotIn('name', self::names())->pluck('name')->all(),
        ];
    }
}
