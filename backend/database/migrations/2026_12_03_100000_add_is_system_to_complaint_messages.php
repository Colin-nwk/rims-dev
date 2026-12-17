<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * System messages ("Ticket resolved by …") become a real flag instead of text that starts with
 * "***", and message text typed by people is escaped once on the server so the chat can no
 * longer be used to run scripts in another user's session.
 */
return new class extends Migration
{
    private const PUBLIC_FORM_PREFIX = '<div style="margin-bottom: 16px;">';

    public function up(): void
    {
        Schema::table('complaint_messages', function (Blueprint $table) {
            $table->boolean('is_system')->default(false)->after('is_internal');
        });

        DB::table('complaint_messages')->where('content', 'like', '***%')->update(['is_system' => true]);

        DB::table('complaint_messages')
            ->where('is_system', false)
            ->where('content', 'not like', self::PUBLIC_FORM_PREFIX.'%')
            ->orderBy('id')
            ->chunkById(200, function ($messages): void {
                foreach ($messages as $message) {
                    DB::table('complaint_messages')
                        ->where('id', $message->id)
                        ->update(['content' => nl2br(e($message->content))]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('complaint_messages', function (Blueprint $table) {
            $table->dropColumn('is_system');
        });
    }
};
