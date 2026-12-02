<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The help desk list is filtered by status and ordered by the latest activity.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('complaints', function (Blueprint $table) {
            $table->index(['status', 'updated_at'], 'complaints_status_updated_at_idx');
            $table->index('created_at', 'complaints_created_at_idx');
        });
    }

    public function down(): void
    {
        Schema::table('complaints', function (Blueprint $table) {
            $table->dropIndex('complaints_status_updated_at_idx');
            $table->dropIndex('complaints_created_at_idx');
        });
    }
};
