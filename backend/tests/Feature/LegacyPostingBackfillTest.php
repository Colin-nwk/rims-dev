<?php

namespace Tests\Feature;

use App\Models\Prison;
use App\Models\Staff;
use App\Models\StaffPosting;
use App\Models\State;
use App\Models\Zone;
use App\Support\LegacyPostingBackfill;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class LegacyPostingBackfillTest extends TestCase
{
    use RefreshDatabase;

    public function test_legacy_columns_are_converted_into_postings_and_dropped(): void
    {
        $zone = Zone::factory()->create(['zone' => 'C']);
        $state = State::factory()->create(['state' => 'Kogi', 'zone_id' => $zone->id]);
        $other = State::factory()->create(['state' => 'Kwara', 'zone_id' => $zone->id]);
        $prison = Prison::factory()->create(['state_id' => $state->id, 'prison_name' => 'Koton Karfe']);

        LegacyPostingBackfill::addLegacyColumns();
        $this->assertTrue(Schema::hasColumn('staff', 'assigned_state'));

        $custodial = Staff::factory()->create(['prison' => $prison->id]);
        $assigned = Staff::factory()->create();
        $commandOnly = Staff::factory()->create();
        $headquarters = Staff::factory()->create();
        $unknown = Staff::factory()->create();

        DB::table('staff')->where('id', $assigned->id)->update(['assigned_state' => $state->id]);
        DB::table('staff')->where('id', $commandOnly->id)->update(['assigned_state' => 0, 'present_command' => $other->id]);
        DB::table('staff')->where('id', $headquarters->id)->update(['assigned_state' => 38]);
        DB::table('staff')->where('id', $unknown->id)->update(['assigned_state' => 0]);

        LegacyPostingBackfill::run();
        LegacyPostingBackfill::dropLegacyColumns();

        $this->assertFalse(Schema::hasColumn('staff', 'assigned_state'));

        $this->assertSame('custodial_center', $custodial->fresh()->posting_category);
        $this->assertSame('Koton Karfe, Kogi', $custodial->fresh()->station);
        $this->assertSame('state', $assigned->fresh()->posting_category);
        $this->assertSame($zone->id, (int) $assigned->fresh()->zone_id);
        $this->assertSame($other->id, (int) $commandOnly->fresh()->posting_state_id);
        $this->assertSame('headquarters', $headquarters->fresh()->posting_category);
        $this->assertNull($headquarters->fresh()->posting_state_id);
        $this->assertNull($unknown->fresh()->posting_category);

        $this->assertSame(4, StaffPosting::query()->where('status', 'active')->count());
    }
}
