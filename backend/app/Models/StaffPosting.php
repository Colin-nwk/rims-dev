<?php

namespace App\Models;

use Database\Factories\StaffPostingFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class StaffPosting extends Model
{
    use \App\Traits\FilterableTrait, HasFactory;

    /**
     * Create a new factory instance for the model.
     */
    protected static function newFactory(): StaffPostingFactory
    {
        return StaffPostingFactory::new();
    }

    protected $fillable = [
        'service_no',
        'type',
        'posting_category',
        'zone_id',
        'state_id',
        'prison_id',
        'training_institute_id',
        'station_name',
        'station_location',
        'start_date',
        'end_date',
        'status',
        'reason',
        'remarks',
        'created_by_type',
        'created_by_id',
    ];

    protected $casts = [
        'start_date' => 'date',
        'end_date' => 'date',
    ];

    public $searchable = [
        'service_no',
        'station_name',
        'station_location',
        'staff.surname',
        'staff.first_name',
    ];

    public $filterable = [
        'service_no',
        'type',
        'posting_category',
        'state_id',
        'zone_id',
        'training_institute_id',
        'status',
        'station_name',
    ];

    /**
     * Filter by state, using the same key as the staff directory filters.
     */
    public function filterPostingStateId($query, mixed $value): void
    {
        if ($value !== null && $value !== '') {
            $query->where('state_id', (int) $value);
        }
    }

    /**
     * Filter by custodial center (prison id), using the same key as the staff directory filters.
     */
    public function filterPrison($query, mixed $value): void
    {
        if ($value !== null && $value !== '') {
            $query->where('prison_id', (int) $value);
        }
    }

    /**
     * Get the staff record associated with the posting.
     */
    public function staff(): BelongsTo
    {
        return $this->belongsTo(Staff::class, 'service_no', 'service_no');
    }

    public function state(): BelongsTo
    {
        return $this->belongsTo(State::class, 'state_id');
    }

    public function zone(): BelongsTo
    {
        return $this->belongsTo(Zone::class, 'zone_id');
    }

    public function prison(): BelongsTo
    {
        return $this->belongsTo(Prison::class, 'prison_id');
    }

    public function trainingInstitute(): BelongsTo
    {
        return $this->belongsTo(TrainingInstitute::class, 'training_institute_id');
    }

    /**
     * Get the user/staff who created the posting (polymorphic).
     */
    public function creator(): MorphTo
    {
        return $this->morphTo('creator', 'created_by_type', 'created_by_id');
    }

    /**
     * Scope a query to only include active postings.
     */
    public function scopeActive($query)
    {
        return $query->where('status', 'active');
    }

    /**
     * Scope a query to only include postings of a specific type.
     */
    public function scopeOfType($query, string $type)
    {
        return $query->where('type', $type);
    }

    /**
     * Check if the posting is currently active.
     */
    public function isCurrentlyActive(): bool
    {
        return $this->status === 'active'
            && ($this->end_date === null || $this->end_date->isFuture());
    }

    /**
     * Get the posting type label.
     */
    public function getTypeLabelAttribute(): string
    {
        return match ($this->posting_category ?? $this->type) {
            'headquarters' => 'Headquarters',
            'zone' => 'Zone',
            'state' => 'State',
            'custodial_center' => 'Custodial Center',
            'special_institute' => 'Special Institute',
            'farm_center' => 'Farm Center',
            'training_school' => 'Training School',
            'other' => 'Other',
            default => ucfirst(str_replace('_', ' ', (string) $this->type)),
        };
    }
}
