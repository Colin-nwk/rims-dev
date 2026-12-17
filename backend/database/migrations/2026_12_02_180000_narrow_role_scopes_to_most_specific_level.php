<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

return new class extends Migration
{
    /**
     * Role scope matches when ANY of prison, state or zone matches, but the role form saved
     * all three (zone -> state -> custodial center). A role meant for one custodial center
     * therefore covered its whole zone. Keep only the most specific level, and no scope at
     * all on full-access roles.
     */
    public function up(): void
    {
        $affected = DB::table('roles')
            ->where(fn ($query) => $query
                ->where(fn ($q) => $q->where('scopeless', true)->where(fn ($ids) => $ids->whereNotNull('prison_id')->orWhereNotNull('state_id')->orWhereNotNull('zone_id')))
                ->orWhere(fn ($q) => $q->whereNotNull('prison_id')->where(fn ($ids) => $ids->whereNotNull('state_id')->orWhereNotNull('zone_id')))
                ->orWhere(fn ($q) => $q->whereNotNull('state_id')->whereNotNull('zone_id')))
            ->get(['id', 'slug', 'scopeless', 'prison_id', 'state_id', 'zone_id']);

        foreach ($affected as $role) {
            Log::info('Narrowing role scope', (array) $role);
        }

        DB::table('roles')->where('scopeless', true)->update(['prison_id' => null, 'state_id' => null, 'zone_id' => null]);
        DB::table('roles')->whereNotNull('prison_id')->update(['state_id' => null, 'zone_id' => null]);
        DB::table('roles')->whereNotNull('state_id')->update(['zone_id' => null]);
    }

    /**
     * The wider scopes are not restored: they granted more access than intended. The
     * previous values are in the application log.
     */
    public function down(): void {}
};
