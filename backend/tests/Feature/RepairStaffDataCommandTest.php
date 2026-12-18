<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\StaffDetail;
use App\Services\RimsMigrationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use ReflectionClass;
use Tests\TestCase;

class RepairStaffDataCommandTest extends TestCase
{
    use RefreshDatabase;

    /** Writes a staff_details row the way the first migration did: raw, without the casts. */
    private function rawDetails(string $serviceNo, array $values): void
    {
        DB::table('staff_details')->insert(array_merge([
            'service_no' => $serviceNo,
            'created_at' => now(),
            'updated_at' => now(),
        ], $values));
    }

    private function staff(string $serviceNo, ?string $sex): void
    {
        Staff::factory()->create(['service_no' => $serviceNo, 'sex' => $sex, 'ippis' => null]);
    }

    public function test_dry_run_writes_nothing(): void
    {
        $this->staff('S001', 'M');
        $this->rawDetails('S001', ['nin' => '12345678901', 'ippis' => '555001']);

        $this->artisan('rims:repair-staff-data', ['--dry-run' => true])->assertSuccessful();

        $this->assertSame('12345678901', DB::table('staff_details')->where('service_no', 'S001')->value('nin'));
        $this->assertNull(DB::table('staff')->where('service_no', 'S001')->value('ippis'));
        $this->assertSame('M', DB::table('staff')->where('service_no', 'S001')->value('sex'));
    }

    public function test_encrypts_plain_details_fills_ippis_and_normalises_gender(): void
    {
        $this->staff('S001', 'M');
        $this->staff('S002', 'female');
        $this->staff('S003', 'F');
        $this->staff('S004', 'Male');
        $this->staff('S005', null);

        $this->rawDetails('S001', ['nin' => ' 12345678901 ', 'bvn' => '22211133344', 'account_number' => '0123456789', 'ippis' => '555001']);
        $this->rawDetails('S002', ['nin' => '', 'ippis' => '777']); // blank NIN; IPPIS shared with S003
        $this->rawDetails('S003', ['ippis' => '777']);
        $this->rawDetails('S004', ['nin' => encrypt('already-done'), 'ippis' => encrypt('555004')]);
        $this->rawDetails('S005', ['ippis' => '  ']);

        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();

        // The model can read the values again, and they are no longer plain text in the table.
        $s1 = StaffDetail::where('service_no', 'S001')->first();
        $this->assertSame('12345678901', $s1->nin);
        $this->assertSame('22211133344', $s1->bvn);
        $this->assertSame('0123456789', $s1->account_number);
        $this->assertSame('555001', $s1->ippis);
        $this->assertNotSame('22211133344', DB::table('staff_details')->where('service_no', 'S001')->value('bvn'));

        $this->assertNull(DB::table('staff_details')->where('service_no', 'S002')->value('nin'));
        $this->assertSame('already-done', StaffDetail::where('service_no', 'S004')->first()->nin);
        $this->assertNull(DB::table('staff_details')->where('service_no', 'S005')->value('ippis'));

        // staff.ippis: unique numbers copied (plain or already encrypted), shared ones left empty.
        $ippis = DB::table('staff')->pluck('ippis', 'service_no');
        $this->assertSame('555001', $ippis['S001']);
        $this->assertNull($ippis['S002']);
        $this->assertNull($ippis['S003']);
        $this->assertSame('555004', $ippis['S004']);
        $this->assertNull($ippis['S005']);

        $sex = DB::table('staff')->pluck('sex', 'service_no');
        $this->assertSame(['S001' => 'Male', 'S002' => 'Female', 'S003' => 'Female', 'S004' => 'Male', 'S005' => null], $sex->all());
    }

    public function test_second_run_changes_nothing(): void
    {
        $this->staff('S001', 'm');
        $this->rawDetails('S001', ['nin' => '12345678901', 'ippis' => '555001']);

        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();
        $first = DB::table('staff_details')->where('service_no', 'S001')->first();

        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();
        $second = DB::table('staff_details')->where('service_no', 'S001')->first();

        $this->assertSame($first->nin, $second->nin);
        $this->assertSame($first->ippis, $second->ippis);
        $this->assertSame('555001', DB::table('staff')->where('service_no', 'S001')->value('ippis'));
    }

    public function test_migration_mapping_encrypts_details_and_cleans_staff_values(): void
    {
        $service = new RimsMigrationService;
        $reflection = new ReflectionClass($service);
        $reflection->getProperty('unavailableIppis')->setValue($service, ['999' => true]);
        $map = $reflection->getMethod('mapStaffData');

        $old = (object) array_fill_keys([
            'serviceNo', 'email', 'pwrd', 'phone', 'assigned_state', 'prison', 'sname', 'fname', 'othernames',
            'sex', 'iniRank', 'presentRank', 'level', 'Step', 'dob', 'first_appt_date', 'present_appt_date',
            'presentCommand_post_date', 'stateOfOrigin', 'lga', 'dept', 'fileNo', 'duty', 'description', 'photo',
            'last_login', 'verified', 'status', 'presentZone', 'pfa', 'pencom', 'ippis', 'nin', 'bvn',
            'place_of_birth', 'contact_address', 'permanent_home_address', 'height', 'blood_group',
            'blood_genotype', 'complexion', 'hair_colour', 'deformed', 'deformity', 'convicted',
            'previous_conviction', 'next_of_kin1', 'next_of_kin1_relationship', 'next_of_kin1_address',
            'next_of_kin2', 'next_of_kin2_relationship', 'next_of_kin2_address', 'marital_status',
            'no_of_children', 'bank', 'account_no', 'posting', 'posted_to',
        ], null);
        $old->serviceNo = 'S100';
        $old->sex = 'F';
        $old->ippis = ' 4242 ';
        $old->nin = '12345678901';
        $old->bvn = '';
        $old->account_no = '0123456789';

        $row = $map->invoke($service, $old, now()->toDateTimeString(), 'hash');

        $this->assertSame('Female', $row['staff']['sex']);
        $this->assertSame('4242', $row['staff']['ippis']);
        $this->assertSame('12345678901', decrypt($row['details']['nin']));
        $this->assertSame('4242', decrypt($row['details']['ippis']));
        $this->assertSame('0123456789', decrypt($row['details']['account_number']));
        $this->assertNull($row['details']['bvn']);

        // A number another staff member already has is not put in staff.ippis again.
        $old->serviceNo = 'S101';
        $old->ippis = '999';
        $this->assertNull($map->invoke($service, $old, now()->toDateTimeString(), 'hash')['staff']['ippis']);
    }

    public function test_clears_zero_placeholders_and_merges_spellings(): void
    {
        Staff::factory()->create(['service_no' => 'Z001', 'initial_rank' => 0, 'level' => 0, 'department' => 'GD']);
        Staff::factory()->create(['service_no' => 'Z002', 'initial_rank' => null, 'level' => 7, 'department' => 'GD']);
        Staff::factory()->create(['service_no' => 'Z003', 'department' => 'G/D']);
        Staff::factory()->create(['service_no' => 'Z004', 'department' => 'General Duty']);
        $this->rawDetails('Z001', [
            'next_of_kin_relationship' => '0',
            'next_of_kin_address' => '0',
            'next_of_kin_name' => 'Ada',
            'marital_status' => 'MARRIED',
            'contact_address' => encrypt('0'),
            'nin' => '0',
        ]);
        $this->rawDetails('Z002', ['marital_status' => 'complicated']);
        DB::table('staff_education')->insert([
            ['service_no' => 'Z001', 'institution' => 'U', 'start_date' => '2000-01-01', 'type' => 'Bachelor`s', 'created_at' => now(), 'updated_at' => now()],
            ['service_no' => 'Z002', 'institution' => 'U', 'start_date' => '2000-01-01', 'type' => 'Masters Plus', 'created_at' => now(), 'updated_at' => now()],
        ]);

        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();

        $row = DB::table('staff_details')->where('service_no', 'Z001')->first();
        $this->assertNull($row->next_of_kin_relationship);
        $this->assertNull($row->next_of_kin_address);
        $this->assertSame('Ada', $row->next_of_kin_name);
        $this->assertSame('Married', $row->marital_status);
        $this->assertNull($row->contact_address);
        $this->assertNull($row->nin);
        // Unknown values are kept for people to review.
        $this->assertSame('complicated', DB::table('staff_details')->where('service_no', 'Z002')->value('marital_status'));

        $this->assertNull(DB::table('staff')->where('service_no', 'Z001')->value('initial_rank'));
        $this->assertNull(DB::table('staff')->where('service_no', 'Z001')->value('level'));
        $this->assertSame(7, (int) DB::table('staff')->where('service_no', 'Z002')->value('level'));

        $this->assertSame('GD', DB::table('staff')->where('service_no', 'Z003')->value('department'));
        $this->assertSame('General Duty', DB::table('staff')->where('service_no', 'Z004')->value('department'));

        $this->assertSame('Bachelor Degree', DB::table('staff_education')->where('service_no', 'Z001')->value('type'));
        $this->assertSame('Masters Plus', DB::table('staff_education')->where('service_no', 'Z002')->value('type'));

        // A second run finds nothing more to change.
        $before = DB::table('staff_details')->get()->toJson();
        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();
        $this->assertSame($before, DB::table('staff_details')->get()->toJson());
    }

    public function test_numeric_and_lettered_service_numbers_and_nco_spellings(): void
    {
        $this->staff('11222', 'M');
        $this->staff('10646b', 'F');
        $this->rawDetails('11222', ['ippis' => 'PR8022944']);
        $this->rawDetails('10646b', ['ippis' => 'PR8022945']);
        Staff::factory()->create(['service_no' => 'N1', 'department' => 'NCoS']);
        Staff::factory()->create(['service_no' => 'N2', 'department' => 'NCOS']);
        Staff::factory()->create(['service_no' => 'N3', 'department' => "NCO's"]);
        Staff::factory()->create(['service_no' => 'N4', 'department' => 'NCOs']);

        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();

        $this->assertSame('PR8022944', DB::table('staff')->where('service_no', '11222')->value('ippis'));
        $this->assertSame('PR8022945', DB::table('staff')->where('service_no', '10646b')->value('ippis'));
        // The owner's list sends every NCoS / NCOS / NCO's spelling to "NCoS".
        $this->assertSame(
            ['NCoS', 'NCoS', 'NCoS', 'NCoS'],
            DB::table('staff')->whereIn('service_no', ['N1', 'N2', 'N3', 'N4'])->orderBy('service_no')->pluck('department')->all(),
        );
    }

    public function test_the_agreed_department_list_has_no_conflicts_and_renames_staff(): void
    {
        // Throws if a spelling is listed under two names.
        $this->assertNotEmpty(\App\Support\LegacyDepartments::keys());

        $cases = [
            'Z1' => ['WORKS/LOGISTICS ', 'Works & Logistics'],
            'Z2' => ['works', 'Works & Logistics'],
            'Z3' => ["NCO's", 'NCoS'],
            'Z4' => ['Nigeria correctional services', 'Nigerian Correctional Service'],
            'Z5' => ['Veterinary', 'Veterinary Services'],
            'Z6' => ['GD', 'GD'], // not on the list: left to the case/punctuation rule
            'Z7' => ['Welfare unit', 'Welfare'],
        ];
        foreach ($cases as $no => [$from]) {
            Staff::factory()->create(['service_no' => $no, 'department' => $from]);
        }

        $this->artisan('rims:repair-staff-data', ['--force' => true])->assertSuccessful();

        foreach ($cases as $no => [, $to]) {
            $this->assertSame($to, DB::table('staff')->where('service_no', $no)->value('department'), $no);
        }
    }
}
