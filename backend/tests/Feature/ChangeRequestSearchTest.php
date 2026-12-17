<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class ChangeRequestSearchTest extends TestCase
{
    use RefreshDatabase;

    private function approver(): User
    {
        $approver = User::factory()->create(['email' => 'approver@example.org', 'name' => 'Approver']);
        $role = Role::create(['name' => 'Approver', 'slug' => 'approver', 'scopeless' => true]);
        $role->permissions()->attach(Permission::firstOrCreate(['name' => 'change_request.view_all']));
        $approver->roles()->attach($role);
        Gate::define('change_request.view_all', fn () => true);

        return $approver;
    }

    public function test_search_matches_email_name_and_service_number(): void
    {
        $approver = $this->approver();
        $requester = User::factory()->create(['email' => 'clerk@example.org', 'name' => 'Clerk Person']);

        $staff = Staff::factory()->create([
            'service_no' => 'SVC1001',
            'email' => 'okonkwo@example.org',
            'surname' => 'Okonkwo',
        ]);
        $otherStaff = Staff::factory()->create([
            'service_no' => 'SVC2002',
            'email' => 'balogun@example.org',
            'surname' => 'Balogun',
        ]);

        $updateForStaff = ChangeRequest::create([
            'model_type' => Staff::class,
            'model_id' => $staff->id,
            'service_no' => $staff->service_no,
            'type' => 'UPDATE',
            'data' => ['department' => 'Records'],
            'status' => 'PENDING',
            'requested_by_id' => $requester->id,
            'requested_by_type' => User::class,
        ]);
        $updateForOther = ChangeRequest::create([
            'model_type' => Staff::class,
            'model_id' => $otherStaff->id,
            'service_no' => $otherStaff->service_no,
            'type' => 'UPDATE',
            'data' => ['department' => 'Audit'],
            'status' => 'PENDING',
            'requested_by_id' => $approver->id,
            'requested_by_type' => User::class,
        ]);
        $newUser = ChangeRequest::create([
            'model_type' => User::class,
            'type' => 'CREATE',
            'data' => ['name' => 'New Admin', 'email' => 'newadmin@example.org'],
            'status' => 'PENDING',
            'requested_by_id' => $approver->id,
            'requested_by_type' => User::class,
        ]);

        $this->actingAs($approver);

        $ids = fn (string $term) => collect($this->getJson('/api/v1/change-requests?search='.urlencode($term))->assertOk()->json('data.data'))
            ->pluck('id')
            ->sort()
            ->values()
            ->all();

        // Email of the staff member the request is about
        $this->assertSame([$updateForStaff->id], $ids('okonkwo@example.org'));
        // Email inside the request data (user creation)
        $this->assertSame([$newUser->id], $ids('newadmin@example.org'));
        // Email of whoever submitted the request
        $this->assertSame([$updateForStaff->id], $ids('clerk@example.org'));
        // Partial service number and staff surname
        $this->assertSame([$updateForOther->id], $ids('SVC20'));
        $this->assertSame([$updateForStaff->id], $ids('Okonkwo'));
        $this->assertSame([], $ids('no-such-person@example.org'));
    }
}
