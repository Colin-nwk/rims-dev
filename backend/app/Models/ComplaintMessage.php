<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class ComplaintMessage extends Model
{
    protected static function booted(): void
    {
        // Keeps the cached Help Desk unread badge in step with every change.
        static::saved(fn () => \App\Support\ComplaintUnreadCache::bump());
        static::deleted(fn () => \App\Support\ComplaintUnreadCache::bump());
    }

    use HasFactory;

    protected $fillable = [
        'complaint_id',
        'sender_id',
        'sender_type',
        'content',
        'is_internal',
        'is_system',
    ];

    protected $casts = [
        'is_internal' => 'boolean',
        'is_system' => 'boolean',
        'created_at' => 'datetime',
    ];

    protected $appends = [
        'sender_name',
        'sender_role',
        'timestamp',
    ];

    /**
     * The name is sent with every message, so the sender record itself is not.
     */
    protected $hidden = [
        'sender',
    ];

    public function complaint(): BelongsTo
    {
        return $this->belongsTo(Complaint::class);
    }

    public function sender(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * Compares the type as well as the id, because staff and admin users can share an id.
     */
    public function isSentBy(Model $user): bool
    {
        return $this->sender_type === get_class($user)
            && (int) $this->sender_id === (int) $user->getKey();
    }

    public function getSenderNameAttribute(): ?string
    {
        $sender = $this->sender;
        if (! $sender) {
            return 'Unknown';
        }

        if ($sender instanceof Staff) {
            return "{$sender->first_name} {$sender->surname}";
        }

        if ($sender instanceof User) {
            return $sender->name;
        }

        return 'Unknown';
    }

    public function getSenderRoleAttribute(): string
    {
        if ($this->sender_type === User::class) {
            return 'admin';
        }

        return 'staff';
    }

    public function getTimestampAttribute(): string
    {
        return $this->created_at?->format('M d, Y H:i') ?? '';
    }
}
