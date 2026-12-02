<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The staff directory sorts newest first by default; index the sort column
     * so each page doesn't sort the whole staff table.
     */
    public function up(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->index('created_at', 'staff_created_at_idx');
        });
    }

    public function down(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->dropIndex('staff_created_at_idx');
        });
    }
};
