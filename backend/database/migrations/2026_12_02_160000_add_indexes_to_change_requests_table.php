<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The approvals list filters by status and sorts newest first, searches and scopes by
     * service number, and matches requests to their record by model type and id.
     */
    public function up(): void
    {
        Schema::table('change_requests', function (Blueprint $table) {
            $table->index(['status', 'created_at'], 'change_requests_status_created_at_idx');
            $table->index('created_at', 'change_requests_created_at_idx');
            $table->index('service_no', 'change_requests_service_no_idx');
            $table->index(['model_type', 'model_id'], 'change_requests_model_idx');
        });
    }

    public function down(): void
    {
        Schema::table('change_requests', function (Blueprint $table) {
            $table->dropIndex('change_requests_status_created_at_idx');
            $table->dropIndex('change_requests_created_at_idx');
            $table->dropIndex('change_requests_service_no_idx');
            $table->dropIndex('change_requests_model_idx');
        });
    }
};
