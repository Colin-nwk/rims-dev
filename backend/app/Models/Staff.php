<?php

namespace App\Models;

use App\Services\StatisticsService;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

/**
 * @method \Laravel\Sanctum\NewAccessToken createToken(string $name, array $abilities = ['*'], \DateTimeInterface|null $expiresAt = null)
 */
class Staff extends Authenticatable
{
    /** @use HasFactory<\Database\Factories\StaffFactory> */
    use \App\Traits\AuthorizesScopedAccess, \App\Traits\FilterableTrait, \App\Traits\HasRolesTrait, \App\Traits\RetirementTrait, HasApiTokens, HasFactory, Notifiable;

    protected static function boot()
    {
        parent::boot();

        // Track initial rank when staff is first created
        static::created(function ($staff) {
            $changedBy = self::getAuthenticatedUserId();
            $careerRecords = [];

            // Track initial rank if provided
            if ($staff->present_rank) {
                // Load the relationship to get rank name
                $staff->load('presentRank');
                $rankName = $staff->presentRank?->title ?? $staff->present_rank;

                $careerRecords[] = [
                    'service_no' => $staff->service_no,
                    'field_changed' => 'present_rank',
                    'old_value' => null,
                    'new_value' => $rankName,
                    'effective_date' => now(),
                    'reason' => 'Initial rank assignment',
                    'changed_by' => $changedBy,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
            }

            // Bulk insert for better performance
            if (! empty($careerRecords)) {
                StaffCareer::insert($careerRecords);
            }
        });

        // Track changes to rank when staff is updated (posting movements live in staff_postings)
        static::updating(function ($staff) {
            $changes = $staff->getDirty();

            if (! isset($changes['present_rank'])) {
                return;
            }

            $changedBy = self::getAuthenticatedUserId();
            $careerRecords = [];

            // Handle rank changes
            if (isset($changes['present_rank'])) {
                // Get old rank name using relationship
                $oldRankName = null;
                if ($staff->getOriginal('present_rank')) {
                    $oldRank = Ranking::find($staff->getOriginal('present_rank'));
                    $oldRankName = $oldRank?->title ?? $staff->getOriginal('present_rank');
                }

                // Get new rank name using relationship
                $newRankName = null;
                if ($changes['present_rank']) {
                    $newRank = Ranking::find($changes['present_rank']);
                    $newRankName = $newRank?->title ?? $changes['present_rank'];
                }

                $careerRecords[] = [
                    'service_no' => $staff->service_no,
                    'field_changed' => 'present_rank',
                    'old_value' => $oldRankName,
                    'new_value' => $newRankName,
                    'effective_date' => now(),
                    'reason' => 'Rank update',
                    'changed_by' => $changedBy,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
            }

            // Bulk insert
            if (! empty($careerRecords)) {
                StaffCareer::insert($careerRecords);
            }
        });

        static::saved(fn () => StatisticsService::flushCache());
        static::deleted(fn () => StatisticsService::flushCache());
    }

    /**
     * Get the authenticated user ID from the request context.
     */
    protected static function getAuthenticatedUserId(): ?int
    {
        if (app()->bound('request')) {
            $request = app('request');
            $user = $request->user();
            if ($user) {
                return $user->id;
            }
        }

        return null;
    }

    protected $fillable = [
        'service_no',
        'email',
        'password',
        'phone_number',
        'prison',
        'posting_category',
        'posting_state_id',
        'surname',
        'first_name',
        'other_names',
        'sex',
        'initial_rank',
        'present_rank',
        'level',
        'step',
        'dob',
        'date_of_first_appointment',
        'present_appointment_date',
        'command_post_date',
        'station',
        'state_of_origin',
        'lga',
        'department',
        'work_distribution_id',
        'training_institute_id',
        'directorate_id',
        'staff_status_id',
        'file_no',
        'ippis',
        'duty',
        'description',
        'photo',
        'last_login',
        'is_verified',
        'status',
        'zone_id',
    ];

    public $searchable = [
        'service_no',
        'surname',
        'first_name',
        'email',
        'file_no',
        'ippis',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $appends = [
        'retirement_date_formatted',
        'is_retired',
        'retirement_time_remaining',
        'present_rank_name',
        'initial_rank_name',
    ];

    /**
     * Get the route key for the model.
     */
    public function getRouteKeyName(): string
    {
        return 'service_no';
    }

    public $filterable = [
        'status',
        'posting_state_id',
        'posting_category',
        'prison',
        'sex',
        'initial_rank',
        'present_rank',
        'level',
        'department',
        'zone_id',
        'station',
        'work_distribution_id',
        'training_institute_id',
        'directorate_id',
        'staff_status_id',
    ];

    /**
     * Filter by Age Range.
     * Supported formats: "18-20", "less 18", "18+", "above 18"
     */
    public function filterAgeRange($query, $value)
    {
        \App\Helpers\FilterHelper::applyAgeRangeFilter($query, $value);
    }

    /**
     * Filter by posting_state_id (FK to states.id).
     * Accepts a numeric id from the client, or a state name (legacy / wrong client).
     */
    public function filterPostingStateId($query, $value): void
    {
        if ($value === '' || $value === null) {
            return;
        }
        if (is_numeric($value)) {
            $query->where('posting_state_id', (int) $value);

            return;
        }
        $stateId = State::query()->where('state', (string) $value)->value('id');
        if ($stateId) {
            $query->where('posting_state_id', $stateId);
        } else {
            $query->whereRaw('1 = 0');
        }
    }

    /**
     * Filter by posting category; "none" matches staff who are not posted.
     */
    public function filterPostingCategory($query, $value): void
    {
        if ($value === '' || $value === null) {
            return;
        }
        if ($value === 'none') {
            $query->whereNull('posting_category');

            return;
        }
        $query->where('posting_category', $value);
    }

    /**
     * Legacy alias: assigned_state was replaced by the derived posting state.
     */
    public function filterAssignedState($query, $value): void
    {
        $this->filterPostingStateId($query, $value);
    }

    /**
     * Filter by prison (FK to prisons.id).
     * Accepts a numeric id from the client, or a prison_name (legacy).
     */
    public function filterPrison($query, $value): void
    {
        if ($value === '' || $value === null) {
            return;
        }
        if (is_numeric($value)) {
            $query->where('prison', (int) $value);

            return;
        }
        $prisonId = Prison::query()->where('prison_name', (string) $value)->value('id');
        if ($prisonId) {
            $query->where('prison', $prisonId);
        } else {
            $query->whereRaw('1 = 0');
        }
    }

    protected function casts(): array
    {
        return [
            'dob' => 'date',
            'date_of_first_appointment' => 'date',
            'last_login' => 'datetime',
            'password' => 'hashed',
        ];
    }

    public function details()
    {
        return $this->hasOne(StaffDetail::class, 'service_no', 'service_no');
    }

    public function education()
    {
        return $this->hasMany(StaffEducation::class, 'service_no', 'service_no');
    }

    public function documents()
    {
        return $this->hasMany(StaffDocument::class, 'service_no', 'service_no');
    }

    public function careerHistory()
    {
        return $this->hasMany(StaffCareer::class, 'service_no', 'service_no')->orderBy('created_at', 'desc');
    }

    public function postings()
    {
        return $this->hasMany(StaffPosting::class, 'service_no', 'service_no');
    }

    public function activePosting()
    {
        return $this->hasOne(StaffPosting::class, 'service_no', 'service_no')->where('status', 'active');
    }

    public function postingState()
    {
        return $this->belongsTo(State::class, 'posting_state_id');
    }

    public function zone()
    {
        return $this->belongsTo(Zone::class, 'zone_id');
    }

    public function prisonRelation()
    {
        return $this->belongsTo(Prison::class, 'prison');
    }

    public function initialRank()
    {
        return $this->belongsTo(Ranking::class, 'initial_rank');
    }

    public function presentRank()
    {
        return $this->belongsTo(Ranking::class, 'present_rank');
    }

    public function workDistribution()
    {
        return $this->belongsTo(WorkDistribution::class, 'work_distribution_id');
    }

    public function trainingInstitute()
    {
        return $this->belongsTo(TrainingInstitute::class, 'training_institute_id');
    }

    public function directorate()
    {
        return $this->belongsTo(Directorate::class, 'directorate_id');
    }

    public function staffStatus()
    {
        return $this->belongsTo(Status::class, 'staff_status_id');
    }

    /**
     * Get all postings created by this staff member.
     */
    public function createdPostings()
    {
        return $this->morphMany(StaffPosting::class, 'creator');
    }

    /**
     * Get the present rank name from the relationship
     */
    public function getPresentRankNameAttribute(): ?string
    {
        return $this->presentRank?->title;
    }

    /**
     * Get the initial rank name from the relationship
     */
    public function getInitialRankNameAttribute(): ?string
    {
        return $this->initialRank?->title;
    }

    /**
     * Staff columns that posting, document and qualification list rows show.
     *
     * @var list<string>
     */
    public const LIST_ROW_COLUMNS = ['id', 'service_no', 'surname', 'first_name', 'other_names', 'photo', 'present_rank', 'updated_at'];

    /**
     * Eager load for a related list: only the row columns and the present rank, in two queries.
     *
     * @return array<string, \Closure>
     */
    public static function listRowRelation(string $relation = 'staff'): array
    {
        return [
            $relation => fn ($query) => $query->select(self::LIST_ROW_COLUMNS)->with('presentRank:id,title'),
        ];
    }

    /**
     * Serialize list-row staff with just the rank name, not the retirement and initial rank
     * fields (those need columns and relations the list does not load).
     *
     * @param  iterable<\Illuminate\Database\Eloquent\Model>  $rows
     */
    public static function trimListRowAppends(iterable $rows, string $relation = 'staff'): void
    {
        foreach ($rows as $row) {
            $staff = $row->getRelation($relation);
            if ($staff instanceof self) {
                $staff->setAppends(['present_rank_name'])->makeHidden('presentRank');
            }
        }
    }

    /**
     * Code printed in the ID card's QR link (/staff/{service_no}?code=…). Derived from the app
     * key, so only the server can make one, and it never changes for a service number.
     */
    public static function idCardVerificationCode(string $serviceNo): string
    {
        return substr(hash_hmac('sha256', 'id-card|'.$serviceNo, (string) config('app.key')), 0, 16);
    }
}
