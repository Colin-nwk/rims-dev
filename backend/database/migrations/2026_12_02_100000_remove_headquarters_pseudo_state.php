<?php

use App\Services\PostingResolver;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * "National Headquarters" was stored as a pseudo-state in `states`. Headquarters is now a posting
 * category of its own with no state and no zone, so the row is removed and references cleared.
 */
return new class extends Migration
{
    public function up(): void
    {
        $hqId = DB::table('states')->where('state', 'National Headquarters')->value('id');

        if (! $hqId) {
            return;
        }

        $prisons = DB::table('prisons')->where('state_id', $hqId)->count();
        $lgas = DB::getSchemaBuilder()->hasTable('lga') ? DB::table('lga')->where('state_id', $hqId)->count() : 0;

        if ($prisons > 0 || $lgas > 0) {
            throw new RuntimeException("Cannot remove the National Headquarters state: {$prisons} prisons and {$lgas} LGAs still reference it.");
        }

        DB::table('staff')->where('posting_state_id', $hqId)->update([
            'posting_category' => PostingResolver::HEADQUARTERS,
            'posting_state_id' => null,
            'prison' => null,
        ]);

        DB::table('staff')->where('posting_category', PostingResolver::HEADQUARTERS)->update([
            'posting_state_id' => null,
            'zone_id' => null,
        ]);

        DB::table('staff_postings')->where('state_id', $hqId)->update([
            'posting_category' => PostingResolver::HEADQUARTERS,
            'state_id' => null,
        ]);

        DB::table('roles')->where('state_id', $hqId)->update(['state_id' => null]);

        DB::table('states')->where('id', $hqId)->delete();
    }

    public function down(): void
    {
        // The pseudo-state is intentionally not restored.
    }
};
