<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphToMany;

class Role extends Model
{
    protected $fillable = [
        'name',
        'slug',
        'prison_id',
        'state_id',
        'zone_id',
        'scopeless',
    ];

    protected $casts = [
        'scopeless' => 'boolean',
    ];

    protected static function booted()
    {
        $flush = fn () => app(\App\Services\PermissionResolver::class)->flush();

        static::saved($flush);
        static::deleted($flush);
    }

    public function permissions()
    {
        return $this->belongsToMany(Permission::class)->using(RolePermission::class);
    }

    /**
     * Admin accounts holding this role.
     */
    public function users(): MorphToMany
    {
        return $this->morphedByMany(User::class, 'model', 'model_has_roles')->using(ModelHasRole::class);
    }

    /**
     * Staff accounts holding this role.
     */
    public function staff(): MorphToMany
    {
        return $this->morphedByMany(Staff::class, 'model', 'model_has_roles')->using(ModelHasRole::class);
    }

    public function prison()
    {
        return $this->belongsTo(Prison::class);
    }

    public function state()
    {
        return $this->belongsTo(State::class);
    }

    public function zone()
    {
        return $this->belongsTo(Zone::class);
    }
}
