<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ComplaintUnreadTest extends TestCase
{
    use RefreshDatabase;

    private Staff $owner;

    private Staff $admin;

    private Complaint $ticket;

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['view', 'create', 'reply', 'resolve', 'delete'] as $action) {
            Permission::firstOrCreate(['name' => "complaint.{$action}"]);
        }
        (new \App\Providers\AppServiceProvider($this->app))->boot();

        $this->owner = Staff::factory()->create();
        $this->admin = $this->makeAdmin();
        $this->ticket = Complaint::create([
            'subject' => 'Salary query',
            'category' => 'Payroll',
            'created_by' => $this->owner->id,
            'created_by_type' => Staff::class,
        ]);
    }

    private function makeAdmin(): Staff
    {
        $admin = Staff::factory()->create();
        $role = Role::create(['name' => 'Help desk '.uniqid(), 'slug' => 'help-desk-'.uniqid(), 'scopeless' => true]);
        $role->permissions()->attach(Permission::whereIn('name', ['complaint.view', 'complaint.reply', 'complaint.resolve'])->pluck('id'));
        $admin->roles()->attach($role);

        return $admin;
    }

    private function say(Staff $sender, string $content, array $extra = []): int
    {
        return $this->ticket->messages()->create([
            'sender_id' => $sender->id,
            'sender_type' => Staff::class,
            'content' => $content,
            ...$extra,
        ])->id;
    }

    private function unreadFor(Staff $user): int
    {
        return (int) $this->actingAs($user, 'sanctum')->getJson('/api/v1/complaints/unread-count')->assertOk()->json('data.unread');
    }

    public function test_the_count_route_is_not_mistaken_for_a_ticket_id(): void
    {
        $this->actingAs($this->owner, 'sanctum')
            ->getJson('/api/v1/complaints/unread-count')
            ->assertOk()
            ->assertJsonPath('data.unread', 0);
    }

    public function test_a_staff_message_is_unread_for_the_help_desk_team_but_not_for_the_sender(): void
    {
        $this->say($this->owner, 'Please help');

        $this->assertSame(1, $this->unreadFor($this->admin));
        $this->assertSame(0, $this->unreadFor($this->owner));
    }

    public function test_an_admin_reply_is_unread_for_the_person_who_filed_the_ticket(): void
    {
        $this->say($this->admin, 'We are looking into it');

        $this->assertSame(1, $this->unreadFor($this->owner));
        $this->assertSame(0, $this->unreadFor($this->admin));
    }

    public function test_opening_the_ticket_clears_the_count_and_the_pointer_only_moves_forward(): void
    {
        $first = $this->say($this->owner, 'One');
        $second = $this->say($this->owner, 'Two');

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/v1/complaints/{$this->ticket->id}/read", ['last_message_id' => $second])
            ->assertOk();
        $this->assertSame(0, $this->unreadFor($this->admin));

        // An older id (a slow request arriving late) does not bring messages back.
        $this->postJson("/api/v1/complaints/{$this->ticket->id}/read", ['last_message_id' => $first])->assertOk();
        $this->assertSame(0, $this->unreadFor($this->admin));

        // A pointer cannot be pushed past messages that do not exist yet.
        $this->postJson("/api/v1/complaints/{$this->ticket->id}/read", ['last_message_id' => 9999])->assertOk();
        $this->say($this->owner, 'Three');
        $this->assertSame(1, $this->unreadFor($this->admin));
    }

    public function test_existing_messages_are_not_unread_after_the_deploy_baseline(): void
    {
        $old = $this->say($this->owner, 'Written before the deploy');
        Complaint::query()->whereKey($this->ticket->id)->update(['read_baseline_message_id' => $old]);

        $this->assertSame(0, $this->unreadFor($this->admin));

        $this->say($this->owner, 'Written after the deploy');
        $this->assertSame(1, $this->unreadFor($this->admin));
    }

    public function test_system_notes_and_internal_notes_do_not_count_and_admins_ignore_each_other(): void
    {
        $otherAdmin = $this->makeAdmin();

        $this->say($this->admin, 'Ticket marked as Resolved by someone', ['is_system' => true]);
        $this->say($this->admin, 'Internal chat', ['is_internal' => true]);
        $this->say($otherAdmin, 'Another admin writing');
        // The person who filed the ticket still sees a reply from any admin, but not notes or internal chat.

        $this->assertSame(1, $this->unreadFor($this->owner));
        $this->assertSame(0, $this->unreadFor($this->admin));
    }

    public function test_the_list_flags_unread_tickets(): void
    {
        $this->say($this->owner, 'Please help');

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/complaints')
            ->assertOk()
            ->assertJsonPath('data.data.0.is_unread', true);

        $this->postJson("/api/v1/complaints/{$this->ticket->id}/read", ['last_message_id' => $this->ticket->messages()->max('id')])->assertOk();

        $this->getJson('/api/v1/complaints')->assertJsonPath('data.data.0.is_unread', false);
    }
}
