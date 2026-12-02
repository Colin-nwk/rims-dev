<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ComplaintListPerformanceTest extends TestCase
{
    use RefreshDatabase;

    private function makeAdmin(): Staff
    {
        foreach (['view', 'reply', 'resolve'] as $action) {
            Permission::firstOrCreate(['name' => "complaint.{$action}"]);
        }
        (new \App\Providers\AppServiceProvider($this->app))->boot();

        $admin = Staff::factory()->create();
        $role = Role::create(['name' => 'Help desk', 'slug' => 'help-desk', 'scopeless' => true]);
        $role->permissions()->attach(Permission::whereIn('name', ['complaint.view', 'complaint.reply', 'complaint.resolve'])->pluck('id'));
        $admin->roles()->attach($role);

        return $admin;
    }

    private function seedTickets(int $tickets, int $messagesEach): void
    {
        $admin = User::factory()->create();

        for ($i = 0; $i < $tickets; $i++) {
            $staff = Staff::factory()->create();
            $complaint = Complaint::create([
                'subject' => "Ticket {$i}",
                'category' => 'IT',
                'created_by' => $staff->id,
                'created_by_type' => Staff::class,
            ]);

            for ($m = 0; $m < $messagesEach; $m++) {
                $sender = $m % 2 === 0 ? $staff : $admin;
                $complaint->messages()->create([
                    'sender_id' => $sender->id,
                    'sender_type' => get_class($sender),
                    'content' => "Message {$m}",
                ]);
            }
        }
    }

    /**
     * Queries for one request, measured after an identical first request so that one-off work
     * (the user's role lookup) is not counted.
     */
    private function queriesForList(string $url): int
    {
        $this->getJson($url)->assertOk();

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson($url)->assertOk();
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }

    public function test_list_query_count_does_not_grow_with_tickets_or_messages(): void
    {
        $viewer = $this->makeAdmin();
        $this->actingAs($viewer, 'sanctum');

        $this->seedTickets(3, 1);
        $small = $this->queriesForList('/api/v1/complaints');

        $this->seedTickets(12, 20);
        $large = $this->queriesForList('/api/v1/complaints');

        $this->assertSame($small, $large, 'The number of queries changed with the amount of data.');
    }

    public function test_list_rows_are_slim(): void
    {
        $viewer = $this->makeAdmin();
        $this->seedTickets(1, 3);

        $row = $this->actingAs($viewer, 'sanctum')->getJson('/api/v1/complaints')->assertOk()->json('data.data.0');

        $this->assertArrayHasKey('created_by_name', $row);
        $this->assertArrayNotHasKey('messages', $row);
        $this->assertArrayNotHasKey('creator', $row);
    }

    public function test_thread_does_not_send_sender_records(): void
    {
        $viewer = $this->makeAdmin();
        $this->seedTickets(1, 2);

        $ticket = Complaint::first();
        $thread = $this->actingAs($viewer, 'sanctum')->getJson("/api/v1/complaints/{$ticket->id}")->assertOk()->json('data');

        $this->assertCount(2, $thread['messages']);
        $this->assertArrayNotHasKey('sender', $thread['messages'][0]);
        $this->assertArrayHasKey('sender_name', $thread['messages'][0]);
        $this->assertArrayNotHasKey('creator', $thread);
    }
}
