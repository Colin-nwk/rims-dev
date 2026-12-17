<?php

use App\Services\PostingResolver;
use App\Support\StaffOriginNormalizer;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * - training_institute_id now only means "posted to this special institute": clear stale values.
 * - State of origin / LGA are rewritten to the exact lookup-table names so dropdowns match.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('staff')
            ->whereNotNull('training_institute_id')
            ->where(fn ($q) => $q->whereNull('posting_category')->orWhere('posting_category', '!=', PostingResolver::SPECIAL_INSTITUTE))
            ->update(['training_institute_id' => null]);

        StaffOriginNormalizer::run();
    }

    public function down(): void
    {
        // Data clean-up; not reversible.
    }
};
