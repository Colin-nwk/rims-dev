<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Adds a "Profile Update" help desk category for staff profile change requests.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('complaints', function (Blueprint $table) {
            $table->enum('category', ['Payroll', 'Leave', 'Workplace', 'IT', 'Profile Update', 'Other'])->default('Other')->change();
        });
    }

    public function down(): void
    {
        DB::table('complaints')->where('category', 'Profile Update')->update(['category' => 'Other']);

        Schema::table('complaints', function (Blueprint $table) {
            $table->enum('category', ['Payroll', 'Leave', 'Workplace', 'IT', 'Other'])->default('Other')->change();
        });
    }
};
