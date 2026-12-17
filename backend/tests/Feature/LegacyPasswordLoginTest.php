<?php

namespace Tests\Feature;

use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class LegacyPasswordLoginTest extends TestCase
{
    use RefreshDatabase;

    protected function staffWithStoredPassword(string $stored): Staff
    {
        $staff = Staff::factory()->create(['service_no' => 'OLD1', 'status' => 1]);
        // Write the raw value: the model's "hashed" cast would hash it again.
        DB::table('staff')->where('id', $staff->id)->update(['password' => $stored]);

        return $staff;
    }

    public function test_an_old_sha256_password_logs_in_and_is_upgraded_to_bcrypt(): void
    {
        $staff = $this->staffWithStoredPassword(hash('sha256', 'old-secret'));

        $this->postJson('/api/v1/staff/login', ['service_no' => 'OLD1', 'password' => 'old-secret'])->assertOk();

        $stored = DB::table('staff')->where('id', $staff->id)->value('password');
        $this->assertStringStartsWith('$2y$', $stored);
        $this->assertTrue(Hash::check('old-secret', $stored));

        $this->postJson('/api/v1/staff/login', ['service_no' => 'OLD1', 'password' => 'old-secret'])->assertOk();
    }

    public function test_an_old_md5_password_logs_in(): void
    {
        $this->staffWithStoredPassword(strtoupper(md5('old-secret')));

        $this->postJson('/api/v1/staff/login', ['service_no' => 'OLD1', 'password' => 'old-secret'])->assertOk();
    }

    public function test_a_wrong_password_against_an_old_hash_is_refused_and_left_alone(): void
    {
        $staff = $this->staffWithStoredPassword($old = hash('sha256', 'old-secret'));

        $this->postJson('/api/v1/staff/login', ['service_no' => 'OLD1', 'password' => 'wrong'])->assertStatus(422);

        $this->assertSame($old, DB::table('staff')->where('id', $staff->id)->value('password'));
    }

    public function test_a_staff_without_a_password_cannot_log_in(): void
    {
        $staff = Staff::factory()->create(['service_no' => 'OLD1', 'status' => 1]);
        DB::table('staff')->where('id', $staff->id)->update(['password' => null]);

        $this->postJson('/api/v1/staff/login', ['service_no' => 'OLD1', 'password' => 'password'])->assertStatus(422);
    }
}
