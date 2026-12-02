<?php

namespace App\Models;

use App\Services\PermissionResolver;
use Illuminate\Database\Eloquent\Relations\MorphPivot;

/**
 * Pivot between roles and the users / staff they are assigned to.
 */
class ModelHasRole extends MorphPivot
{
    protected $table = 'model_has_roles';

    public $incrementing = false;

    protected static function booted(): void
    {
        $flush = fn () => app(PermissionResolver::class)->flush();

        static::created($flush);
        static::updated($flush);
        static::deleted($flush);
    }
}
