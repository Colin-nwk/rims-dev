<?php

namespace Tests\Feature;

use App\Models\State;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class GenericDataCacheTest extends TestCase
{
    use RefreshDatabase;

    public function test_second_call_is_served_from_cache_with_an_etag(): void
    {
        State::factory()->create(['state' => 'Lagos', 'status' => true]);

        $first = $this->getJson('/api/v1/generic-data')->assertOk();
        $etag = $first->headers->get('ETag');
        $this->assertNotEmpty($etag);
        $this->assertContains('Lagos', collect($first->json('data.states'))->pluck('state')->all());

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson('/api/v1/generic-data')->assertOk();
        $this->assertCount(0, DB::getQueryLog());
        DB::disableQueryLog();

        $this->getJson('/api/v1/generic-data', ['If-None-Match' => $etag])->assertStatus(304);
    }

    public function test_changing_a_lookup_clears_the_cache(): void
    {
        State::factory()->create(['state' => 'Lagos', 'status' => true]);
        $this->getJson('/api/v1/generic-data')->assertOk();

        $this->actingAs(User::factory()->create());
        Gate::define('generic.create', fn () => true);
        $this->postJson('/api/v1/directorates', ['name' => 'Logistics', 'status' => true])->assertCreated();

        $directorates = collect($this->getJson('/api/v1/generic-data')->assertOk()->json('data.directorates'))->pluck('name')->all();
        $this->assertContains('Logistics', $directorates);
    }
}
