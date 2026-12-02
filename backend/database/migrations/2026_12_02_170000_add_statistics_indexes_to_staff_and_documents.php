<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Index the columns the statistics page groups and filters by
     * (age and eligibility buckets, LGA, custodial center, initial rank, document expiry).
     */
    public function up(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->index('dob', 'staff_dob_idx');
            $table->index('present_appointment_date', 'staff_present_appointment_date_idx');
            $table->index('lga', 'staff_lga_idx');
            $table->index('prison', 'staff_prison_idx');
            $table->index('initial_rank', 'staff_initial_rank_idx');
        });

        Schema::table('staff_documents', function (Blueprint $table) {
            $table->index('expires_at', 'staff_documents_expires_at_idx');
        });
    }

    public function down(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->dropIndex('staff_dob_idx');
            $table->dropIndex('staff_present_appointment_date_idx');
            $table->dropIndex('staff_lga_idx');
            $table->dropIndex('staff_prison_idx');
            $table->dropIndex('staff_initial_rank_idx');
        });

        Schema::table('staff_documents', function (Blueprint $table) {
            $table->dropIndex('staff_documents_expires_at_idx');
        });
    }
};
