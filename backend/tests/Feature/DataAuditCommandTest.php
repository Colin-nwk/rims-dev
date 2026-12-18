<?php

namespace Tests\Feature;

use App\Models\Staff;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DataAuditCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_reports_counts_and_writes_nothing(): void
    {
        config(['database.connections.audit_old' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        Schema::connection('audit_old')->create('staff', function (Blueprint $t) {
            $t->id();
            foreach (['serviceNo', 'sex', 'presentRank', 'stateOfOrigin', 'dept', 'level', 'presentZone', 'assigned_state', 'prison', 'dob'] as $c) {
                $t->string($c)->nullable();
            }
            $t->integer('status')->nullable();
            $t->integer('deleted')->default(0);
        });
        DB::connection('audit_old')->table('staff')->insert([
            ['serviceNo' => 'E1', 'dept' => 'GD', 'presentZone' => 'Zone A', 'status' => 1],
            ['serviceNo' => 'E2', 'dept' => '0', 'presentZone' => null, 'status' => 0],
        ]);
        foreach (['E1', 'E2'] as $no) {
            Staff::factory()->create(['service_no' => $no, 'sex' => null, 'present_rank' => null, 'state_of_origin' => null, 'department' => null, 'level' => null]);
        }
        Staff::factory()->create(['service_no' => 'OLD1', 'dob' => '1950-01-01', 'status' => 1]);
        $before = DB::table('staff')->get()->toJson();

        $this->artisan('rims:data-audit', ['--old' => 'audit_old'])
            ->expectsOutputToContain('New database: 2 staff')
            ->expectsOutputToContain('Of these, 1 of 2 have at least one of those fields')
            ->expectsOutputToContain('Old total: 2')
            ->assertSuccessful();

        $this->assertSame($before, DB::table('staff')->get()->toJson());
    }

    public function test_runs_without_the_old_database(): void
    {
        $this->artisan('rims:data-audit', ['--old' => 'missing_connection'])
            ->expectsOutputToContain('only the new database is checked')
            ->assertSuccessful();
    }
}
