<?php

namespace App\Models;

use App\Services\PermissionResolver;
use App\Traits\FilterableTrait;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Complaint extends Model
{
    protected static function booted(): void
    {
        // Keeps the cached Help Desk unread badge in step with every change.
        static::saved(fn () => \App\Support\ComplaintUnreadCache::bump());
        static::deleted(fn () => \App\Support\ComplaintUnreadCache::bump());
    }

    use FilterableTrait, HasFactory;

    protected $searchable = [
        'subject',
    ];

    protected $filterable = [
        'category',
        'priority',
        'status',
    ];

    protected $fillable = [
        'subject',
        'category',
        'priority',
        'status',
        'created_by',
        'created_by_type',
    ];

    protected $casts = [
        'created_at' => 'datetime',
        'updated_at' => 'datetime',
        'is_unread' => 'boolean',
    ];

    protected $appends = [
        'created_by_name',
    ];

    /**
     * Only the name is needed by the API, so the creator record itself is not sent, and the
     * unread baseline is bookkeeping for the server.
     */
    protected $hidden = [
        'creator',
        'read_baseline_message_id',
    ];

    public function creator(): MorphTo
    {
        return $this->morphTo(__FUNCTION__, 'created_by_type', 'created_by');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(ComplaintMessage::class)->orderBy('id');
    }

    public function getCreatedByNameAttribute(): ?string
    {
        if (! $this->creator) {
            return null;
        }

        // Admin users (User model) have 'name', Staff have 'first_name' and 'surname'
        if ($this->creator instanceof User) {
            return $this->creator->name;
        }

        return "{$this->creator->first_name} {$this->creator->surname}";
    }

    /**
     * Staff and admin users live in different tables and can share an id, so "is this mine"
     * always compares the type as well as the id.
     */
    public function isCreatedBy(Model $user): bool
    {
        return $this->created_by_type === get_class($user)
            && (int) $this->created_by === (int) $user->getKey();
    }

    /**
     * The tickets a user may see.
     *
     * - Without the complaint.view permission, or when only their own tickets are wanted: the
     *   tickets they created.
     * - With a scopeless role: every ticket.
     * - Otherwise: their own tickets plus those created by staff inside the state, zone or prison
     *   of the roles that grant complaint.view. A role without any scope falls back to the
     *   viewer's own posting location.
     */
    public function scopeVisibleTo(Builder $query, Model $user, bool $onlyMine = false): Builder
    {
        if ($onlyMine || ! $user->can('complaint.view')) {
            return $query->where(fn (Builder $own) => self::ownedBy($own, $user));
        }

        $roles = app(PermissionResolver::class)->rolesGranting($user, 'complaint.view');

        if ($roles->contains('scopeless', true)) {
            return $query;
        }

        $prisonIds = $roles->pluck('prison_id')->filter()->unique()->values()->all();
        $stateIds = $roles->pluck('state_id')->filter()->unique()->values()->all();
        $zoneIds = $roles->pluck('zone_id')->filter()->unique()->values()->all();

        if ($prisonIds === [] && $stateIds === [] && $zoneIds === [] && $user instanceof Staff) {
            if ($user->prison) {
                $prisonIds = [$user->prison];
            } elseif ($user->posting_state_id) {
                $stateIds = [$user->posting_state_id];
            } elseif ($user->zone_id) {
                $zoneIds = [$user->zone_id];
            }
        }

        return $query->where(function (Builder $visible) use ($user, $prisonIds, $stateIds, $zoneIds) {
            self::ownedBy($visible, $user);

            if ($prisonIds === [] && $stateIds === [] && $zoneIds === []) {
                return;
            }

            $visible->orWhereHasMorph('creator', [Staff::class], function (Builder $creator) use ($prisonIds, $stateIds, $zoneIds) {
                $creator->where(function (Builder $location) use ($prisonIds, $stateIds, $zoneIds) {
                    if ($prisonIds !== []) {
                        $location->orWhereIn('prison', $prisonIds);
                    }
                    if ($stateIds !== []) {
                        $location->orWhereIn('posting_state_id', $stateIds);
                    }
                    if ($zoneIds !== []) {
                        $location->orWhereIn('zone_id', $zoneIds);
                    }
                });
            });
        });
    }

    /**
     * Narrow to tickets created by staff posted in a given state, zone or prison.
     *
     * @param  array{state_id?: mixed, zone_id?: mixed, prison_id?: mixed}  $location
     */
    public function scopeCreatedInLocation(Builder $query, array $location): Builder
    {
        $columns = ['state_id' => 'posting_state_id', 'zone_id' => 'zone_id', 'prison_id' => 'prison'];

        foreach ($columns as $filter => $column) {
            $value = $location[$filter] ?? null;

            if ($value === null || $value === '') {
                continue;
            }

            $query->whereHasMorph('creator', [Staff::class], fn (Builder $creator) => $creator->where($column, $value));
        }

        return $query;
    }

    /**
     * Load only the creator's name (the list shows nothing else about them).
     */
    public function scopeWithCreatorName(Builder $query): Builder
    {
        return $query->with(['creator' => fn (MorphTo $creator) => $creator->constrain([
            Staff::class => fn ($staff) => $staff->select(['id', 'first_name', 'surname']),
            User::class => fn ($user) => $user->select(['id', 'name']),
        ])]);
    }

    public function filterCreatedFrom(Builder $query, mixed $value): void
    {
        if ($date = self::parseDate($value)) {
            $query->whereDate('complaints.created_at', '>=', $date);
        }
    }

    public function filterCreatedTo(Builder $query, mixed $value): void
    {
        if ($date = self::parseDate($value)) {
            $query->whereDate('complaints.created_at', '<=', $date);
        }
    }

    /**
     * Tickets with messages the user has not seen yet.
     */
    public function scopeHasUnreadFor(Builder $query, Model $user, bool $asManager): Builder
    {
        return $query->whereExists(self::unreadMessages($user, $asManager)->selectRaw('1'));
    }

    /**
     * Adds an is_unread flag to every ticket in the list, in the same query.
     */
    public function scopeWithUnreadFlagFor(Builder $query, Model $user, bool $asManager): Builder
    {
        $unread = self::unreadMessages($user, $asManager)->selectRaw('1');

        return $query
            ->select('complaints.*')
            ->selectRaw("exists ({$unread->toSql()}) as is_unread", $unread->getBindings());
    }

    /**
     * Messages the user has not seen, for the ticket in the outer query:
     * - after their read pointer (or after the ticket's baseline when they have none yet);
     * - not sent by them and not system notes;
     * - for the ticket's creator: any reply except internal notes;
     * - for managers on other people's tickets: only what the creator wrote, while unresolved.
     */
    private static function unreadMessages(Model $user, bool $asManager): Builder
    {
        $type = get_class($user);
        $id = $user->getKey();

        return ComplaintMessage::query()
            ->from('complaint_messages as unread_messages')
            ->whereColumn('unread_messages.complaint_id', 'complaints.id')
            ->where('unread_messages.is_system', false)
            ->whereRaw(
                'unread_messages.id > coalesce((select last_read_message_id from complaint_reads '
                .'where complaint_reads.complaint_id = complaints.id and complaint_reads.reader_type = ? '
                .'and complaint_reads.reader_id = ?), complaints.read_baseline_message_id, 0)',
                [$type, $id]
            )
            ->whereRaw('not (unread_messages.sender_type = ? and unread_messages.sender_id = ?)', [$type, $id])
            ->where(function ($scope) use ($type, $id, $asManager) {
                $scope->where(function ($asCreator) use ($type, $id) {
                    $asCreator->where('complaints.created_by_type', $type)
                        ->where('complaints.created_by', $id)
                        ->where('unread_messages.is_internal', false);
                });

                if ($asManager) {
                    $scope->orWhere(function ($asOther) use ($type, $id) {
                        $asOther->whereRaw('not (complaints.created_by_type = ? and complaints.created_by = ?)', [$type, $id])
                            ->whereColumn('unread_messages.sender_type', 'complaints.created_by_type')
                            ->whereColumn('unread_messages.sender_id', 'complaints.created_by')
                            ->where('complaints.status', '!=', 'resolved');
                    });
                }
            });
    }

    private static function ownedBy(Builder $query, Model $user): Builder
    {
        return $query->where('complaints.created_by_type', get_class($user))
            ->where('complaints.created_by', $user->getKey());
    }

    private static function parseDate(mixed $value): ?string
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return Carbon::parse($value)->toDateString();
        } catch (\Throwable) {
            return null;
        }
    }

    // Helper methods for Scoped Authorization (Gate checks)
    public function getPrisonId()
    {
        return $this->creator?->prison; // Staff model uses 'prison' for ID? Check Staff model.
    }

    public function getStateId()
    {
        return $this->creator?->posting_state_id;
    }

    public function getZoneId()
    {
        return $this->creator?->zone_id;
    }
}
