<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Replaces assigned_state / initial_command / present_command on staff with a
 * category-driven current posting, and makes staff_postings the posting history.
 *
 * Posting categories: headquarters | zone | state | custodial_center | special_institute
 *
 * Note: change requests that were pending before this migration may still carry
 * assigned_state / initial_command / present_command in their data. Those keys are
 * no longer fillable and are silently ignored when such a request is approved.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->string('posting_category')->nullable()->after('prison');
            $table->unsignedBigInteger('posting_state_id')->nullable()->after('posting_category');
            $table->index('posting_category');
            $table->index('posting_state_id');
        });

        Schema::table('staff_postings', function (Blueprint $table) {
            $table->string('type')->nullable()->change();
            $table->string('station_name')->nullable()->change();
            $table->date('start_date')->nullable()->change();
            $table->string('posting_category')->nullable()->after('type');
            $table->unsignedBigInteger('zone_id')->nullable()->after('posting_category');
            $table->unsignedBigInteger('state_id')->nullable()->after('zone_id');
            $table->unsignedBigInteger('prison_id')->nullable()->after('state_id');
            $table->unsignedBigInteger('training_institute_id')->nullable()->after('prison_id');
            $table->index('posting_category');
            $table->index('zone_id');
            $table->index('state_id');
            $table->index('prison_id');
            $table->index('training_institute_id');
        });

        $this->backfill();

        Schema::table('staff', function (Blueprint $table) {
            $table->dropIndex('staff_assigned_appointment_idx');
        });

        Schema::table('staff', function (Blueprint $table) {
            $table->dropColumn(['assigned_state', 'initial_command', 'present_command']);
        });

        Schema::table('staff', function (Blueprint $table) {
            $table->index(['posting_state_id', 'date_of_first_appointment'], 'staff_posting_state_appointment_idx');
        });
    }

    private function backfill(): void
    {
        $hqId = DB::table('states')->where('state', 'National Headquarters')->value('id');

        // Legacy data uses 0 / dangling ids for "unassigned"; only real states and centres count.
        $validStates = DB::table('states')->select('id');
        $validPrisons = DB::table('prisons')->select('id');

        // Custodial centre postings: state comes from the centre itself.
        DB::table('staff')->whereIn('prison', $validPrisons)->update([
            'posting_category' => 'custodial_center',
            'posting_state_id' => DB::raw('COALESCE((SELECT prisons.state_id FROM prisons WHERE prisons.id = staff.prison), staff.assigned_state)'),
        ]);

        if ($hqId) {
            DB::table('staff')->whereNull('posting_category')->where('assigned_state', $hqId)->update([
                'posting_category' => 'headquarters',
                'posting_state_id' => $hqId,
            ]);
        }

        DB::table('staff')->whereNull('posting_category')->whereIn('assigned_state', $validStates)->update([
            'posting_category' => 'state',
            'posting_state_id' => DB::raw('assigned_state'),
        ]);

        // Fallback: many imported records only carry the present command (a state id).
        if ($hqId) {
            DB::table('staff')->whereNull('posting_category')->where('present_command', $hqId)->update([
                'posting_category' => 'headquarters',
                'posting_state_id' => $hqId,
            ]);
        }

        DB::table('staff')->whereNull('posting_category')->whereIn('present_command', $validStates)->update([
            'posting_category' => 'state',
            'posting_state_id' => DB::raw('present_command'),
        ]);

        // Zone follows the posting state so zone-scoped access and zone statistics stay consistent.
        DB::table('staff')->whereNotNull('posting_state_id')->update([
            'zone_id' => DB::raw('(SELECT states.zone_id FROM states WHERE states.id = staff.posting_state_id)'),
        ]);

        // Seed one active history row per categorised staff so history has a starting point.
        $states = DB::table('states')->pluck('state', 'id');
        $prisons = DB::table('prisons')->pluck('prison_name', 'id');
        $now = now();
        $hasRealDate = fn ($date) => $date && ! str_starts_with((string) $date, '0000');

        DB::table('staff')
            ->whereNotNull('posting_category')
            ->select(['id', 'service_no', 'posting_category', 'posting_state_id', 'prison', 'command_post_date', 'date_of_first_appointment'])
            ->orderBy('id')
            ->chunk(1000, function ($rows) use ($states, $prisons, $now, $hasRealDate) {
                $existing = DB::table('staff_postings')
                    ->whereIn('service_no', $rows->pluck('service_no'))
                    ->where('status', 'active')
                    ->pluck('service_no')
                    ->flip();

                $inserts = [];
                foreach ($rows as $row) {
                    if (isset($existing[$row->service_no])) {
                        continue;
                    }

                    $stateName = $states[$row->posting_state_id] ?? null;
                    $label = match ($row->posting_category) {
                        'custodial_center' => trim(($prisons[$row->prison] ?? 'Custodial Centre').($stateName ? ', '.$stateName : '')),
                        'headquarters' => 'National Headquarters',
                        default => $stateName ? $stateName.' Command' : null,
                    };

                    $inserts[] = [
                        'service_no' => $row->service_no,
                        'posting_category' => $row->posting_category,
                        'state_id' => $row->posting_state_id,
                        'prison_id' => $row->posting_category === 'custodial_center' ? $row->prison : null,
                        'station_name' => $label,
                        'start_date' => $hasRealDate($row->command_post_date) ? $row->command_post_date : null,
                        'status' => 'active',
                        'reason' => 'Initial posting (migrated)',
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }

                if ($inserts) {
                    DB::table('staff_postings')->insert($inserts);
                }
            });

        // The staff record's station mirrors the active posting's label.
        DB::table('staff')->whereNotNull('posting_category')->update([
            'station' => DB::raw("(SELECT sp.station_name FROM staff_postings sp WHERE sp.service_no = staff.service_no AND sp.status = 'active' ORDER BY sp.id DESC LIMIT 1)"),
        ]);
    }

    public function down(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->dropIndex('staff_posting_state_appointment_idx');
        });

        Schema::table('staff', function (Blueprint $table) {
            $table->unsignedBigInteger('assigned_state')->nullable()->after('phone_number');
            $table->unsignedBigInteger('initial_command')->nullable();
            $table->unsignedBigInteger('present_command')->nullable();
        });

        DB::table('staff')->update(['assigned_state' => DB::raw('posting_state_id')]);

        Schema::table('staff', function (Blueprint $table) {
            $table->index(['assigned_state', 'date_of_first_appointment'], 'staff_assigned_appointment_idx');
            $table->dropIndex(['posting_category']);
            $table->dropIndex(['posting_state_id']);
        });

        Schema::table('staff', function (Blueprint $table) {
            $table->dropColumn(['posting_category', 'posting_state_id']);
        });

        DB::table('staff_postings')->where('reason', 'Initial posting (migrated)')->delete();

        Schema::table('staff_postings', function (Blueprint $table) {
            $table->dropIndex(['posting_category']);
            $table->dropIndex(['zone_id']);
            $table->dropIndex(['state_id']);
            $table->dropIndex(['prison_id']);
            $table->dropIndex(['training_institute_id']);
        });

        Schema::table('staff_postings', function (Blueprint $table) {
            $table->dropColumn(['posting_category', 'zone_id', 'state_id', 'prison_id', 'training_institute_id']);
        });
    }
};
