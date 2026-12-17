<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class StaffDocument extends Model
{
    /** @use HasFactory<\Database\Factories\StaffDocumentFactory> */
    use \App\Traits\FilterableTrait, HasFactory;

    /**
     * Document types users can choose (kept in step with the frontend list).
     *
     * @var list<string>
     */
    public const DOCUMENT_TYPES = [
        'birth_certificate',
        'confirmation_certificate',
        'national_id',
        'passport',
        'appointment_letter',
        'promotion_letter',
        'transfer_letter',
        'service_file',
        'other',
    ];

    public $searchable = [
        'document_name',
        'service_no',
        'notes',
        'staff.surname',
        'staff.first_name',
    ];

    public $filterable = [
        'verification_status',
        'document_type',
        'service_no',
        'verifier_id',
        'verifier_type',
    ];

    protected $fillable = [
        'service_no',
        'document_type',
        'document_name',
        'file_path',
        'file_size',
        'mime_type',
        'verification_status',
        'verifier_id',
        'verifier_type',
        'verified_at',
        'rejection_reason',
        'notes',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'verified_at' => 'datetime',
            'expires_at' => 'date',
            'file_size' => 'integer',
        ];
    }

    public function staff()
    {
        return $this->belongsTo(Staff::class, 'service_no', 'service_no');
    }

    /**
     * Only documents expiring on or after the given date.
     */
    public function filterExpiresAtFrom($query, mixed $value): void
    {
        if ($value !== null && $value !== '') {
            $query->whereDate('expires_at', '>=', $value);
        }
    }

    /**
     * Only documents expiring on or before the given date.
     */
    public function filterExpiresAtTo($query, mixed $value): void
    {
        if ($value !== null && $value !== '') {
            $query->whereDate('expires_at', '<=', $value);
        }
    }

    /**
     * Filter by the owning staff member's posting category (same keys as the staff directory).
     */
    public function filterPostingCategory($query, mixed $value): void
    {
        $this->whereStaff($query, $value, fn ($staffQuery) => (new Staff)->filterPostingCategory($staffQuery, $value));
    }

    /**
     * Filter by the owning staff member's posting state.
     */
    public function filterPostingStateId($query, mixed $value): void
    {
        $this->whereStaff($query, $value, fn ($staffQuery) => (new Staff)->filterPostingStateId($staffQuery, $value));
    }

    /**
     * Filter by the owning staff member's custodial center.
     */
    public function filterPrison($query, mixed $value): void
    {
        $this->whereStaff($query, $value, fn ($staffQuery) => (new Staff)->filterPrison($staffQuery, $value));
    }

    /**
     * Filter by the owning staff member's zone.
     */
    public function filterZoneId($query, mixed $value): void
    {
        $this->whereStaff($query, $value, fn ($staffQuery) => $staffQuery->where('zone_id', (int) $value));
    }

    /**
     * Filter by the owning staff member's special institute.
     */
    public function filterTrainingInstituteId($query, mixed $value): void
    {
        $this->whereStaff($query, $value, fn ($staffQuery) => $staffQuery->where('training_institute_id', (int) $value));
    }

    /**
     * Apply a constraint to the owning staff record, ignoring empty filter values.
     */
    protected function whereStaff($query, mixed $value, \Closure $constraint): void
    {
        if ($value === null || $value === '') {
            return;
        }

        $query->whereHas('staff', $constraint);
    }

    public function verifier()
    {
        return $this->morphTo();
    }

    public function isPending(): bool
    {
        return $this->verification_status === 'pending';
    }

    public function isVerified(): bool
    {
        return $this->verification_status === 'verified';
    }

    public function isRejected(): bool
    {
        return $this->verification_status === 'rejected';
    }

    public function isExpired(): bool
    {
        return $this->expires_at && $this->expires_at->isPast();
    }
}
