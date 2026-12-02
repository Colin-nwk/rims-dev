<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Remembers, per reader, the last message of each ticket they have seen. That is what the
 * unread counter on the Help Desk menu link is based on.
 *
 * Tickets that already exist get a baseline (their newest message today), so nobody opens the
 * app after this deploy to a badge full of old messages.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('complaint_reads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('complaint_id')->constrained('complaints')->cascadeOnDelete();
            $table->string('reader_type');
            $table->unsignedBigInteger('reader_id');
            $table->unsignedBigInteger('last_read_message_id')->default(0);
            $table->timestamps();

            $table->unique(['complaint_id', 'reader_type', 'reader_id'], 'complaint_reads_reader_unique');
        });

        Schema::table('complaints', function (Blueprint $table) {
            $table->unsignedBigInteger('read_baseline_message_id')->nullable()->after('status');
        });

        DB::statement(
            'update complaints set read_baseline_message_id = '
            .'(select max(id) from complaint_messages where complaint_messages.complaint_id = complaints.id)'
        );
    }

    public function down(): void
    {
        Schema::table('complaints', function (Blueprint $table) {
            $table->dropColumn('read_baseline_message_id');
        });

        Schema::dropIfExists('complaint_reads');
    }
};
