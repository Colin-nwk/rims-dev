<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Scoped report users are filtered on zone on every request (prison is indexed
     * by the statistics indexes migration), the report cards and sort use status,
     * and the name sort uses surname/first name.
     */
    public function up(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->index('zone_id', 'staff_zone_id_idx');
            $table->index('status', 'staff_status_idx');
            $table->index(['surname', 'first_name'], 'staff_name_idx');
        });
    }

    public function down(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->dropIndex('staff_zone_id_idx');
            $table->dropIndex('staff_status_idx');
            $table->dropIndex('staff_name_idx');
        });
    }
};
