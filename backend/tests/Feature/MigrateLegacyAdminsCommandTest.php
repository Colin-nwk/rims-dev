<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class MigrateLegacyAdminsCommandTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['database.connections.rims_old' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        DB::purge('rims_old');

        Schema::connection('rims_old')->create('admin', function (Blueprint $table) {
            $table->increments('id');
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('email')->nullable();
            $table->string('phone')->nullable();
            $table->string('account_type')->nullable();
            $table->string('image')->nullable();
            $table->string('password')->nullable();
            $table->string('token')->nullable();
            $table->string('last_login')->nullable();
            $table->string('activated')->nullable();
            $table->string('status')->nullable();
        });

        $this->seed(RoleSeeder::class);
    }

    protected function addOldAdmin(array $values): void
    {
        DB::connection('rims_old')->table('admin')->insert(array_merge([
            'first_name' => 'Ada', 'last_name' => 'Obi', 'account_type' => 'admin', 'activated' => '1', 'status' => '1',
        ], $values));
    }

    public function test_it_keeps_bcrypt_passwords_and_gives_the_role(): void
    {
        $this->addOldAdmin(['email' => ' Ada@Corrections.gov.ng ', 'password' => password_hash('old-secret', PASSWORD_BCRYPT)]);

        $this->artisan('rims:migrate-legacy-admins')->assertSuccessful();

        $user = User::where('email', 'ada@corrections.gov.ng')->firstOrFail();
        $this->assertSame('Ada Obi', $user->name);
        $this->assertSame('active', $user->status);
        $this->assertTrue(Hash::check('old-secret', $user->password));
        $this->assertSame(['super-admin'], $user->roles()->pluck('slug')->all());
    }

    public function test_2a_bcrypt_hashes_are_accepted(): void
    {
        $hash = '$2a$'.substr(password_hash('old-secret', PASSWORD_BCRYPT), 4);
        $this->addOldAdmin(['email' => 'ada@corrections.gov.ng', 'password' => $hash]);

        $this->artisan('rims:migrate-legacy-admins')->assertSuccessful();

        $this->assertTrue(Hash::check('old-secret', User::firstOrFail()->password));
    }

    public function test_other_password_formats_get_a_temporary_password(): void
    {
        $this->addOldAdmin(['email' => 'ada@corrections.gov.ng', 'password' => md5('old-secret')]);

        $this->artisan('rims:migrate-legacy-admins')
            ->expectsOutputToContain('Temporary passwords')
            ->assertSuccessful();

        $user = User::firstOrFail();
        $this->assertFalse(Hash::check('old-secret', $user->password));
        $this->assertStringStartsWith('$2y$', $user->password);
    }

    public function test_inactive_admins_stay_inactive(): void
    {
        $this->addOldAdmin(['email' => 'ada@corrections.gov.ng', 'password' => password_hash('x', PASSWORD_BCRYPT), 'activated' => '0']);

        $this->artisan('rims:migrate-legacy-admins')->assertSuccessful();

        $this->assertSame('inactive', User::firstOrFail()->status);
    }

    public function test_existing_emails_and_invalid_emails_are_skipped_and_rerun_is_safe(): void
    {
        User::factory()->create(['email' => 'ada@corrections.gov.ng']);
        $this->addOldAdmin(['email' => 'ada@corrections.gov.ng', 'password' => password_hash('x', PASSWORD_BCRYPT)]);
        $this->addOldAdmin(['email' => '', 'password' => password_hash('x', PASSWORD_BCRYPT)]);
        $this->addOldAdmin(['email' => 'bola@corrections.gov.ng', 'password' => password_hash('x', PASSWORD_BCRYPT)]);

        $this->artisan('rims:migrate-legacy-admins')->assertSuccessful();
        $this->artisan('rims:migrate-legacy-admins')->assertSuccessful();

        $this->assertSame(2, User::count());
        $this->assertSame(1, User::where('email', 'bola@corrections.gov.ng')->count());
    }

    public function test_dry_run_writes_nothing(): void
    {
        $this->addOldAdmin(['email' => 'ada@corrections.gov.ng', 'password' => password_hash('x', PASSWORD_BCRYPT)]);

        $this->artisan('rims:migrate-legacy-admins', ['--dry-run' => true])
            ->expectsOutputToContain('would create')
            ->assertSuccessful();

        $this->assertSame(0, User::count());
    }

    public function test_it_fails_when_the_role_does_not_exist(): void
    {
        $this->artisan('rims:migrate-legacy-admins', ['--role' => 'nope'])->assertFailed();
    }
}
