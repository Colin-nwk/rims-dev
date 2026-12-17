<?php

namespace Tests\Feature;

use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SeedLoadTestStaffCommandTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        @unlink(storage_path('app/loadtest-test.csv'));

        parent::tearDown();
    }

    public function test_it_creates_staff_who_can_log_in_and_writes_a_csv(): void
    {
        $this->artisan('loadtest:seed-staff', ['count' => 3, '--password' => 'Pass1234', '--csv' => 'loadtest-test.csv'])
            ->assertSuccessful();

        $this->assertSame(3, Staff::query()->where('service_no', 'like', 'LOADTEST%')->count());

        $lines = file(storage_path('app/loadtest-test.csv'), FILE_IGNORE_NEW_LINES);
        $this->assertSame(['service_no,password', 'LOADTEST000001,Pass1234', 'LOADTEST000002,Pass1234', 'LOADTEST000003,Pass1234'], $lines);

        $this->postJson('/api/v1/staff/login', ['service_no' => 'LOADTEST000002', 'password' => 'Pass1234'])->assertOk();
    }

    public function test_running_again_continues_the_numbering(): void
    {
        $this->artisan('loadtest:seed-staff', ['count' => 2, '--csv' => 'loadtest-test.csv'])->assertSuccessful();
        $this->artisan('loadtest:seed-staff', ['count' => 2, '--csv' => 'loadtest-test.csv'])->assertSuccessful();

        $this->assertTrue(Staff::query()->where('service_no', 'LOADTEST000004')->exists());
    }

    public function test_delete_removes_only_load_test_staff_and_their_tokens(): void
    {
        $realStaff = Staff::factory()->create(['service_no' => 'REAL0001']);
        $this->artisan('loadtest:seed-staff', ['count' => 2, '--csv' => 'loadtest-test.csv'])->assertSuccessful();
        Staff::query()->where('service_no', 'LOADTEST000001')->sole()->createToken('t');

        $this->artisan('loadtest:seed-staff', ['--delete' => true])->assertSuccessful();

        $this->assertSame(0, Staff::query()->where('service_no', 'like', 'LOADTEST%')->count());
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertModelExists($realStaff);
    }

    public function test_it_refuses_to_run_in_production(): void
    {
        $this->app->detectEnvironment(fn (): string => 'production');

        $this->artisan('loadtest:seed-staff', ['count' => 1])->assertFailed();

        $this->assertSame(0, Staff::query()->count());
    }
}
