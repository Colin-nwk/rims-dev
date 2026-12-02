<?php

namespace App\Models;

use App\Services\PermissionResolver;
use Illuminate\Database\Eloquent\Relations\Pivot;

/**
 * Pivot between roles and permissions. Changing it must clear what the permission resolver
 * remembered for the current request, whichever way it changes (sync, attach, detach).
 */
class RolePermission extends Pivot
{
    protected $table = 'permission_role';

    public $incrementing = false;

    protected static function booted(): void
    {
        $flush = fn () => app(PermissionResolver::class)->flush();

        static::created($flush);
        static::updated($flush);
        static::deleted($flush);
    }
}
