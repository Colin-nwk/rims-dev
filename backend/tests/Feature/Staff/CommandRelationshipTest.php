<?php

namespace Tests\Feature\Staff;

use App\Models\Prison;
use App\Models\Staff;
use App\Models\State;
use App\Models\Zone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CommandRelationshipTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_posting_relationships()
    {
        $zone = Zone::factory()->create();
        $state = State::factory()->create(['state' => 'Lagos', 'zone_id' => $zone->id]);
        $prison = Prison::factory()->create(['state_id' => $state->id, 'prison_name' => 'Ikoyi']);

        $staff = Staff::factory()->create([
            'posting_category' => 'custodial_center',
            'posting_state_id' => $state->id,
            'prison' => $prison->id,
            'zone_id' => $zone->id,
        ]);

        $staff->refresh();

        $this->assertInstanceOf(State::class, $staff->postingState);
        $this->assertEquals('Lagos', $staff->postingState->state);

        $this->assertInstanceOf(Prison::class, $staff->prisonRelation);
        $this->assertEquals('Ikoyi', $staff->prisonRelation->prison_name);

        $this->assertInstanceOf(Zone::class, $staff->zone);
        $this->assertEquals($zone->id, $staff->zone->id);
    }
}
