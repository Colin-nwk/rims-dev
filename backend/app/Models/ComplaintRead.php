<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ComplaintRead extends Model
{
    protected static function booted(): void
    {
        // Keeps the cached Help Desk unread badge in step with every change.
        static::saved(fn () => \App\Support\ComplaintUnreadCache::bump());
        static::deleted(fn () => \App\Support\ComplaintUnreadCache::bump());
    }

    protected $fillable = [
        'complaint_id',
        'reader_type',
        'reader_id',
        'last_read_message_id',
    ];
}
