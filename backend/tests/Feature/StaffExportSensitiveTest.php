<?php

namespace Tests\Feature;

use App\Models\Staff;
use App\Models\StaffDetail;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class StaffExportSensitiveTest extends TestCase
{
    use RefreshDatabase;

    private function staffWithDetails(): void
    {
        Staff::factory()->create(['service_no' => 'EXP001', 'sex' => 'Male', 'phone_number' => '08030000000']);
        StaffDetail::create(['service_no' => 'EXP001', 'nin' => '11122233344', 'bvn' => '55566677788', 'account_number' => '0123456789', 'blood_group' => 'O+']);
    }

    public function test_export_leaves_out_identity_and_bank_details_without_the_permission(): void
    {
        $this->staffWithDetails();
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);
        Gate::define('staff.export_sensitive', fn () => false);

        $response = $this->getJson('/api/v1/staff/export')->assertOk();

        $this->assertStringNotContainsString('11122233344', $response->getContent());
        $this->assertStringNotContainsString('55566677788', $response->getContent());
        $this->assertStringNotContainsString('0123456789', $response->getContent());
        $this->assertStringContainsString('O+', $response->getContent());
    }

    public function test_export_includes_them_with_the_permission(): void
    {
        $this->staffWithDetails();
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);
        Gate::define('staff.export_sensitive', fn () => true);

        $response = $this->getJson('/api/v1/staff/export')->assertOk();

        $this->assertStringContainsString('11122233344', $response->getContent());
        $this->assertStringContainsString('0123456789', $response->getContent());
    }

    public function test_csv_export_streams_the_filtered_directory_without_sensitive_columns(): void
    {
        $this->staffWithDetails();
        Staff::factory()->create(['service_no' => 'EXP002', 'surname' => '=HYPERLINK("x")', 'phone_number' => '+234 803 000 0000', 'sex' => 'Female']);
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);
        Gate::define('staff.export_sensitive', fn () => false);

        $response = $this->get('/api/v1/staff/export/csv')->assertOk();
        $this->assertStringStartsWith('text/csv', $response->headers->get('Content-Type'));
        $csv = $response->streamedContent();

        $this->assertStringStartsWith("\xEF\xBB\xBF\"Service Number\",Surname,", $csv);
        $this->assertStringNotContainsString(',NIN,', $csv);
        // Numbers with a leading zero stay text when Excel opens the file.
        $this->assertStringContainsString('"=""08030000000"""', $csv);
        $this->assertStringNotContainsString('11122233344', $csv);
        $this->assertStringContainsString('EXP001', $csv);
        $this->assertStringContainsString('O+', $csv);
        // A formula is kept as text; a phone number is left alone.
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringContainsString('+234 803 000 0000', $csv);

        // Filters work as in the directory.
        $filtered = $this->get('/api/v1/staff/export/csv?sex=Female')->streamedContent();
        $this->assertStringContainsString('EXP002', $filtered);
        $this->assertStringNotContainsString('EXP001', $filtered);
    }

    public function test_csv_export_includes_sensitive_columns_with_the_permission(): void
    {
        $this->staffWithDetails();
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);
        Gate::define('staff.export_sensitive', fn () => true);

        $csv = $this->get('/api/v1/staff/export/csv')->assertOk()->streamedContent();

        $this->assertStringContainsString(',NIN,BVN,', $csv);
        $this->assertStringContainsString('11122233344', $csv);
        $this->assertStringContainsString('0123456789', $csv);
    }

    public function test_csv_export_needs_staff_view(): void
    {
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => false);

        $this->getJson('/api/v1/staff/export/csv')->assertForbidden();
    }

    public function test_active_filter_counts_like_the_dashboard(): void
    {
        Staff::factory()->create(['service_no' => 'ACT001', 'status' => 1]);
        Staff::factory()->create(['service_no' => 'ACT002', 'status' => 0]);
        $this->actingAs(User::factory()->create());
        Gate::define('staff.view', fn () => true);

        $csv = $this->get('/api/v1/staff/export/csv?status=1')->assertOk()->streamedContent();

        $this->assertStringContainsString('ACT001', $csv);
        $this->assertStringNotContainsString('ACT002', $csv);
    }
}
