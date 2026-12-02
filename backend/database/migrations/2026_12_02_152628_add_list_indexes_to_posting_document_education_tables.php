<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Index the columns the postings, documents and qualifications lists sort and filter by,
     * so each page doesn't scan and sort the whole table.
     */
    public function up(): void
    {
        Schema::table('staff_postings', function (Blueprint $table) {
            $table->index('created_at', 'staff_postings_created_at_idx');
        });

        Schema::table('staff_documents', function (Blueprint $table) {
            $table->index(['verification_status', 'created_at'], 'staff_documents_status_created_idx');
            $table->index('document_type', 'staff_documents_type_idx');
            $table->index('created_at', 'staff_documents_created_at_idx');
        });

        Schema::table('staff_education', function (Blueprint $table) {
            $table->index(['service_no', 'start_date'], 'staff_education_service_start_idx');
            $table->index('start_date', 'staff_education_start_date_idx');
            $table->index('type', 'staff_education_type_idx');
        });
    }

    public function down(): void
    {
        Schema::table('staff_postings', function (Blueprint $table) {
            $table->dropIndex('staff_postings_created_at_idx');
        });

        Schema::table('staff_documents', function (Blueprint $table) {
            $table->dropIndex('staff_documents_status_created_idx');
            $table->dropIndex('staff_documents_type_idx');
            $table->dropIndex('staff_documents_created_at_idx');
        });

        Schema::table('staff_education', function (Blueprint $table) {
            $table->dropIndex('staff_education_service_start_idx');
            $table->dropIndex('staff_education_start_date_idx');
            $table->dropIndex('staff_education_type_idx');
        });
    }
};
