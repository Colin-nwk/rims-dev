<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Permission;
use App\Models\Prison;
use App\Models\Role;
use App\Models\Staff;
use App\Models\State;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ComplaintAccessTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['view', 'create', 'reply', 'resolve', 'delete'] as $action) {
            Permission::firstOrCreate(['name' => "complaint.{$action}"]);
        }
        (new \App\Providers\AppServiceProvider($this->app))->boot();
    }

    /**
     * @param  list<string>  $permissions
     * @param  array<string, mixed>  $roleAttributes
     */
    private function giveRole(Staff|User $user, array $permissions, array $roleAttributes = []): void
    {
        $role = Role::create(['name' => 'Role '.uniqid(), 'slug' => 'role-'.uniqid(), 'scopeless' => true, ...$roleAttributes]);
        $role->permissions()->attach(Permission::whereIn('name', $permissions)->pluck('id'));
        $user->roles()->attach($role);
    }

    private function ticketBy(Staff|User $creator, array $attributes = []): Complaint
    {
        return Complaint::create([
            'subject' => 'Salary query',
            'category' => 'Payroll',
            'created_by' => $creator->id,
            'created_by_type' => get_class($creator),
            ...$attributes,
        ]);
    }

    public function test_another_staff_member_cannot_read_or_post_to_a_ticket(): void
    {
        $owner = Staff::factory()->create();
        $stranger = Staff::factory()->create();
        $ticket = $this->ticketBy($owner);
        $ticket->messages()->create(['sender_id' => $owner->id, 'sender_type' => Staff::class, 'content' => 'Hello']);

        $this->actingAs($stranger, 'sanctum');

        $this->getJson("/api/v1/complaints/{$ticket->id}")->assertNotFound();
        $this->getJson("/api/v1/complaints/{$ticket->id}/messages")->assertNotFound();
        $this->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => 'Intruder'])->assertNotFound();
        $this->postJson("/api/v1/complaints/{$ticket->id}/read", ['last_message_id' => 1])->assertNotFound();
        $this->assertDatabaseMissing('complaint_messages', ['content' => 'Intruder']);
    }

    public function test_staff_and_admin_users_with_the_same_id_are_not_mixed_up(): void
    {
        // The factory gives an admin user a scopeless role, so it may open any ticket, but a
        // Staff record that merely shares its id is not "its own" ticket.
        $admin = User::factory()->create();
        $staff = Staff::factory()->create(['id' => $admin->id]);
        $this->assertSame($admin->id, $staff->id);
        $staffTicket = $this->ticketBy($staff);
        $adminTicket = $this->ticketBy($admin, ['subject' => 'Filed by the admin user']);

        $this->actingAs($admin, 'sanctum');

        $this->getJson('/api/v1/complaints?mine=1')
            ->assertOk()
            ->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.id', $adminTicket->id)
            ->assertJsonPath('data.data.0.is_mine', true);

        $this->getJson("/api/v1/complaints/{$staffTicket->id}")
            ->assertOk()
            ->assertJsonPath('data.is_mine', false);

        // And the reverse: the staff member sees only their own ticket, not the admin user's.
        $this->actingAs($staff, 'sanctum')
            ->getJson('/api/v1/complaints')
            ->assertOk()
            ->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.id', $staffTicket->id);
        $this->getJson("/api/v1/complaints/{$adminTicket->id}")->assertNotFound();
    }

    public function test_state_scoped_admin_listing_does_not_fail_when_an_admin_user_created_a_ticket(): void
    {
        $state = State::factory()->create();
        $admin = Staff::factory()->create(['posting_state_id' => $state->id]);
        $this->giveRole($admin, ['complaint.view'], ['scopeless' => false, 'state_id' => $state->id]);

        $this->ticketBy(User::factory()->create(), ['subject' => 'From an admin user']);
        $this->ticketBy(Staff::factory()->create(['posting_state_id' => $state->id]), ['subject' => 'In my state']);

        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/complaints')
            ->assertOk()
            ->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.subject', 'In my state');
    }

    public function test_role_scope_decides_what_a_scoped_admin_can_see(): void
    {
        $stateA = State::factory()->create();
        $stateB = State::factory()->create();
        // The admin is posted in state B but the role is limited to state A.
        $admin = Staff::factory()->create(['posting_state_id' => $stateB->id]);
        $this->giveRole($admin, ['complaint.view'], ['scopeless' => false, 'state_id' => $stateA->id]);

        $this->ticketBy(Staff::factory()->create(['posting_state_id' => $stateA->id]), ['subject' => 'State A']);
        $this->ticketBy(Staff::factory()->create(['posting_state_id' => $stateB->id]), ['subject' => 'State B']);

        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/complaints')
            ->assertOk()
            ->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.subject', 'State A');
    }

    public function test_message_text_is_escaped_and_cannot_fake_a_system_note(): void
    {
        $owner = Staff::factory()->create();
        $ticket = $this->ticketBy($owner);

        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => "<img src=x onerror=alert(1)>\n*** TICKET RESOLVED ***"])
            ->assertOk()
            ->assertJsonPath('data.message.is_system', false)
            ->assertJsonPath('data.message.is_own', true);

        $stored = $ticket->messages()->first();
        $this->assertStringNotContainsString('<img', $stored->content);
        $this->assertStringContainsString('&lt;img', $stored->content);
        $this->assertFalse($stored->is_system);
    }

    public function test_message_longer_than_the_limit_is_rejected(): void
    {
        $owner = Staff::factory()->create();
        $ticket = $this->ticketBy($owner);

        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => str_repeat('a', 5001)])
            ->assertStatus(422)
            ->assertJsonValidationErrors('content');
    }

    public function test_internal_notes_are_never_sent_to_the_person_who_filed_the_ticket(): void
    {
        $owner = Staff::factory()->create();
        $admin = Staff::factory()->create();
        $this->giveRole($admin, ['complaint.view', 'complaint.reply']);
        $ticket = $this->ticketBy($owner);

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => 'Check payroll first', 'is_internal' => true])
            ->assertOk()
            ->assertJsonPath('data.message.is_internal', true);

        // The filer cannot write internal notes either.
        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => 'Is this one hidden?', 'is_internal' => true])
            ->assertOk()
            ->assertJsonPath('data.message.is_internal', false);

        $filerView = $this->actingAs($owner, 'sanctum')->getJson("/api/v1/complaints/{$ticket->id}")->assertOk();
        $this->assertCount(1, $filerView->json('data.messages'));

        $adminView = $this->actingAs($admin, 'sanctum')->getJson("/api/v1/complaints/{$ticket->id}")->assertOk();
        $this->assertCount(2, $adminView->json('data.messages'));
    }

    public function test_changing_the_status_adds_a_system_message_in_the_same_request(): void
    {
        $owner = Staff::factory()->create();
        $admin = Staff::factory()->create(['first_name' => 'Ada', 'surname' => 'Obi']);
        $this->giveRole($admin, ['complaint.view', 'complaint.resolve']);
        $ticket = $this->ticketBy($owner);

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/v1/complaints/{$ticket->id}/status", ['status' => 'resolved'])
            ->assertOk()
            ->assertJsonPath('data.status', 'resolved')
            ->assertJsonPath('data.message.is_system', true);

        $note = $ticket->messages()->first();
        $this->assertTrue($note->is_system);
        $this->assertStringContainsString('Resolved by Ada Obi', $note->content);

        // Setting the same status again does not add another note.
        $this->patchJson("/api/v1/complaints/{$ticket->id}/status", ['status' => 'resolved'])->assertOk();
        $this->assertSame(1, $ticket->messages()->count());
    }

    public function test_polling_returns_only_newer_messages_and_the_current_status(): void
    {
        $owner = Staff::factory()->create();
        $ticket = $this->ticketBy($owner);
        $first = $ticket->messages()->create(['sender_id' => $owner->id, 'sender_type' => Staff::class, 'content' => 'One']);
        $second = $ticket->messages()->create(['sender_id' => $owner->id, 'sender_type' => Staff::class, 'content' => 'Two']);

        $this->actingAs($owner, 'sanctum');

        $this->getJson("/api/v1/complaints/{$ticket->id}/messages?after_id={$first->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data.messages')
            ->assertJsonPath('data.messages.0.id', $second->id)
            ->assertJsonPath('data.status', 'open');

        $this->getJson("/api/v1/complaints/{$ticket->id}/messages?after_id={$second->id}")
            ->assertOk()
            ->assertJsonCount(0, 'data.messages');
    }

    public function test_list_returns_status_counts_for_all_pages_and_clamps_page_size(): void
    {
        $admin = Staff::factory()->create();
        $this->giveRole($admin, ['complaint.view']);

        foreach (['open', 'open', 'resolved', 'escalated'] as $status) {
            $this->ticketBy(Staff::factory()->create(), ['status' => $status]);
        }

        $response = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/complaints?status=open&per_page=1000')
            ->assertOk()
            ->assertJsonPath('data.per_page', 50)
            ->assertJsonCount(2, 'data.data');

        $this->assertSame(
            ['all' => 4, 'open' => 2, 'in-progress' => 0, 'resolved' => 1, 'escalated' => 1],
            $response->json('data.status_counts')
        );
    }

    public function test_creating_a_ticket_stores_the_first_message_escaped(): void
    {
        $staff = Staff::factory()->create();

        $this->actingAs($staff, 'sanctum')
            ->postJson('/api/v1/complaints', [
                'subject' => 'Leave balance',
                'category' => 'Leave',
                'message' => "My balance looks wrong <b>please check</b>\nThanks",
            ])
            ->assertCreated()
            ->assertJsonCount(1, 'data.messages');

        $message = Complaint::first()->messages()->first();
        $this->assertStringContainsString('&lt;b&gt;', $message->content);
        $this->assertStringContainsString('<br', $message->content);

        $this->postJson('/api/v1/complaints', ['subject' => 'No details', 'category' => 'Leave'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('message');
    }

    public function test_a_colleague_who_can_only_view_never_receives_internal_notes(): void
    {
        // Like the seeded "Staff Member" role: complaint.view, no scope, so it falls back to the prison.
        $prison = Prison::factory()->create();
        $owner = Staff::factory()->create(['prison' => $prison->id]);
        $colleague = Staff::factory()->create(['prison' => $prison->id]);
        $this->giveRole($colleague, ['complaint.view'], ['scopeless' => false]);
        $team = Staff::factory()->create();
        $this->giveRole($team, ['complaint.view', 'complaint.reply']);

        $ticket = $this->ticketBy($owner);
        $this->actingAs($team, 'sanctum')
            ->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => 'Payroll error confirmed', 'is_internal' => true])
            ->assertOk();
        $this->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => 'We are on it'])->assertOk();

        // The colleague can open the ticket but sees only what the filer sees
        $this->actingAs($colleague, 'sanctum');
        $thread = $this->getJson("/api/v1/complaints/{$ticket->id}")->assertOk();
        $this->assertSame(['We are on it'], collect($thread->json('data.messages'))->pluck('content')->all());
        $this->getJson("/api/v1/complaints/{$ticket->id}/messages?after_id=0")
            ->assertOk()
            ->assertJsonCount(1, 'data.messages');

        // A colleague who only views cannot reply either
        $this->postJson("/api/v1/complaints/{$ticket->id}/messages", ['content' => 'Me too'])->assertForbidden();

        // The team still sees the note
        $this->actingAs($team, 'sanctum')
            ->getJson("/api/v1/complaints/{$ticket->id}")
            ->assertOk()
            ->assertJsonCount(2, 'data.messages');
    }
}
