<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Staff;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * The migration that escapes old chat text and flags old system notes rewrites existing rows,
 * so it is run here against rows written the way the old code wrote them.
 */
class ComplaintMessageMigrationTest extends TestCase
{
    use RefreshDatabase;

    private const MIGRATION = 'database/migrations/2026_12_03_100000_add_is_system_to_complaint_messages.php';

    private function insertOldMessage(Complaint $complaint, string $content): int
    {
        return DB::table('complaint_messages')->insertGetId([
            'complaint_id' => $complaint->id,
            'sender_id' => $complaint->created_by,
            'sender_type' => Staff::class,
            'content' => $content,
            'is_internal' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_it_escapes_typed_text_flags_system_notes_and_leaves_public_form_html_alone(): void
    {
        $migration = require base_path(self::MIGRATION);
        $migration->down();

        $complaint = Complaint::factory()->create();
        $plain = $this->insertOldMessage($complaint, "Hello <script>alert(1)</script> & thanks\nSecond line");
        $system = $this->insertOldMessage($complaint, '*** Ticket marked as Resolved by Ada ***');
        $publicHtml = '<div style="margin-bottom: 16px;"><p><strong>Contact Information:</strong></p></div>';
        $public = $this->insertOldMessage($complaint, $publicHtml);

        $migration->up();

        $plainRow = DB::table('complaint_messages')->find($plain);
        $this->assertStringNotContainsString('<script>', $plainRow->content);
        $this->assertStringContainsString('&lt;script&gt;', $plainRow->content);
        $this->assertStringContainsString('&amp; thanks', $plainRow->content);
        $this->assertStringContainsString('<br', $plainRow->content);
        $this->assertEquals(0, $plainRow->is_system);

        $systemRow = DB::table('complaint_messages')->find($system);
        $this->assertEquals(1, $systemRow->is_system);
        $this->assertSame('*** Ticket marked as Resolved by Ada ***', $systemRow->content);

        $publicRow = DB::table('complaint_messages')->find($public);
        $this->assertSame($publicHtml, $publicRow->content);
        $this->assertEquals(0, $publicRow->is_system);
    }

    public function test_repair_migration_restores_double_escaped_rich_text_safely(): void
    {
        $complaint = Complaint::factory()->create();
        $escaped = $this->insertOldMessage($complaint, '&lt;p&gt;I&amp;nbsp;want&amp;nbsp;to update &lt;strong onclick=&quot;x()&quot;&gt;my&lt;/strong&gt; database.&lt;script&gt;alert(1)&lt;/script&gt;&lt;/p&gt;');
        $typed = $this->insertOldMessage($complaint, 'Plain text &amp; thanks');

        (require base_path('database/migrations/2026_12_03_100300_restore_rich_text_complaint_messages.php'))->up();

        $this->assertSame(
            '<p>I want to update <strong>my</strong> database.</p>',
            DB::table('complaint_messages')->find($escaped)->content
        );
        $this->assertSame('Plain text &amp; thanks', DB::table('complaint_messages')->find($typed)->content);
    }

    public function test_baseline_migration_marks_existing_messages_as_already_read(): void
    {
        $baselineMigration = require base_path('database/migrations/2026_12_03_100200_create_complaint_reads_table.php');
        $baselineMigration->down();

        $complaint = Complaint::factory()->create();
        $this->insertOldMessage($complaint, 'First');
        $lastId = $this->insertOldMessage($complaint, 'Second');
        $emptyComplaint = Complaint::factory()->create();

        $baselineMigration->up();

        $this->assertSame($lastId, (int) DB::table('complaints')->where('id', $complaint->id)->value('read_baseline_message_id'));
        $this->assertNull(DB::table('complaints')->where('id', $emptyComplaint->id)->value('read_baseline_message_id'));
    }
}
