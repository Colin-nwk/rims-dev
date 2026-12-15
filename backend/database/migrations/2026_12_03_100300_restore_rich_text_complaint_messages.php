<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The previous migration (add_is_system_to_complaint_messages) escaped every old message that was
 * not from the public form. Messages written with the old rich text editor were already HTML, so
 * they ended up double-escaped and the chat showed raw "<p>…&nbsp;…</p>" text.
 *
 * Here those rows are decoded once and cleaned down to a small set of safe formatting tags with no
 * attributes, so they render as formatted text again without allowing scripts.
 */
return new class extends Migration
{
    private const ALLOWED_TAGS = '<p><br><strong><b><em><i><u><s><ul><ol><li><h1><h2><h3><h4><blockquote>';

    public static function clean(string $escaped): string
    {
        $html = html_entity_decode($escaped, ENT_QUOTES | ENT_HTML5, 'UTF-8');

        // Drop script/style blocks together with their contents, then every tag outside the allowlist.
        $html = preg_replace('#<(script|style)\b[^>]*>.*?</\1>#is', '', $html) ?? '';
        $html = strip_tags($html, self::ALLOWED_TAGS);

        // Allowed tags keep no attributes (no onclick, style, href, ...).
        $html = preg_replace('#<([a-z0-9]+)\b[^>]*?(/?)>#i', '<$1$2>', $html) ?? $html;

        // The editor padded words with non-breaking spaces, which stops long messages from wrapping.
        return trim(str_replace(['&nbsp;', "\u{a0}"], ' ', $html));
    }

    public function up(): void
    {
        DB::table('complaint_messages')
            ->where('is_system', false)
            ->where(function ($query): void {
                foreach (['p', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'blockquote'] as $tag) {
                    $query->orWhere('content', 'like', "&lt;{$tag}&gt;%");
                }
            })
            ->orderBy('id')
            ->chunkById(200, function ($messages): void {
                foreach ($messages as $message) {
                    DB::table('complaint_messages')
                        ->where('id', $message->id)
                        ->update(['content' => self::clean($message->content)]);
                }
            });
    }

    public function down(): void
    {
        // The repaired text cannot be told apart from messages that were always formatted.
    }
};
