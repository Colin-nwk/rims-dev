<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Permission extends Model
{
    protected $fillable = ['name', 'description', 'group'];

    protected static function booted()
    {
        $flush = fn () => app(\App\Services\PermissionResolver::class)->flush();

        static::saved($flush);
        static::deleted($flush);
    }

    public function roles()
    {
        return $this->belongsToMany(Role::class)->using(RolePermission::class);
    }
}
