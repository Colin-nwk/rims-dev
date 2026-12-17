<?php

namespace App\Services;

use App\Models\Prison;
use App\Models\State;
use App\Models\TrainingInstitute;
use App\Models\Zone;

/**
 * Normalises a staff "current posting" payload.
 *
 * Payload keys (shared by the staff form and the staff posting form):
 *   posting_category, zone_id, posting_state_id, prison, training_institute_id
 *
 * The category decides which location field is meaningful; every other location
 * field is cleared, and posting_state_id / zone_id are derived where possible so
 * state- and zone-scoped access keeps working.
 */
class PostingResolver
{
    public const HEADQUARTERS = 'headquarters';

    public const ZONE = 'zone';

    public const STATE = 'state';

    public const CUSTODIAL_CENTER = 'custodial_center';

    public const SPECIAL_INSTITUTE = 'special_institute';

    public const CATEGORIES = [
        self::HEADQUARTERS,
        self::ZONE,
        self::STATE,
        self::CUSTODIAL_CENTER,
        self::SPECIAL_INSTITUTE,
    ];

    public const FIELDS = ['posting_category', 'zone_id', 'posting_state_id', 'prison', 'training_institute_id'];

    /**
     * Legacy id of the "National Headquarters" pseudo-state in old data sources.
     */
    public const LEGACY_HEADQUARTERS_STATE_ID = 38;

    public const HEADQUARTERS_LABEL = 'National Headquarters';

    public static function hasPostingFields(array $data): bool
    {
        return (bool) array_intersect(self::FIELDS, array_keys($data));
    }

    /**
     * Whether a free-text command/state name refers to National Headquarters.
     */
    public static function isHeadquartersName(?string $name): bool
    {
        return $name !== null && preg_match('/\b(headquarters?|hq|nhq)\b/i', $name) === 1;
    }

    /**
     * Merge $data over $current and return the normalised posting fields only.
     * Returns null when no category can be determined.
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $current  current values keyed like FIELDS
     * @return array<string, mixed>|null
     */
    public function normalize(array $data, array $current = []): ?array
    {
        $merged = array_merge(
            array_fill_keys(self::FIELDS, null),
            array_intersect_key($current, array_flip(self::FIELDS)),
            array_intersect_key($data, array_flip(self::FIELDS)),
        );

        $category = $merged['posting_category'] ?: null;
        if (! in_array($category, self::CATEGORIES, true)) {
            return null;
        }

        $out = array_fill_keys(self::FIELDS, null);
        $out['posting_category'] = $category;

        switch ($category) {
            case self::HEADQUARTERS:
                // Headquarters is national: it belongs to no state and no zone.
                break;

            case self::ZONE:
                $out['zone_id'] = $this->intOrNull($merged['zone_id']);
                break;

            case self::STATE:
                $out['posting_state_id'] = $this->intOrNull($merged['posting_state_id']);
                $out['zone_id'] = $out['posting_state_id'] ? State::whereKey($out['posting_state_id'])->value('zone_id') : null;
                break;

            case self::CUSTODIAL_CENTER:
                $out['prison'] = $this->intOrNull($merged['prison']);
                $prisonStateId = $out['prison'] ? Prison::whereKey($out['prison'])->value('state_id') : null;
                $out['posting_state_id'] = $prisonStateId ?? $this->intOrNull($merged['posting_state_id']);
                $out['zone_id'] = $out['posting_state_id'] ? State::whereKey($out['posting_state_id'])->value('zone_id') : null;
                break;

            case self::SPECIAL_INSTITUTE:
                $out['training_institute_id'] = $this->intOrNull($merged['training_institute_id']);
                break;
        }

        return $out;
    }

    /**
     * Current posting fields of a staff record, keyed like FIELDS.
     *
     * @return array<string, mixed>
     */
    public function fromStaff($staff): array
    {
        return [
            'posting_category' => $staff->posting_category,
            'zone_id' => $staff->zone_id,
            'posting_state_id' => $staff->posting_state_id,
            'prison' => $staff->prison,
            'training_institute_id' => $staff->training_institute_id,
        ];
    }

    /**
     * Posting fields of a staff_postings row, keyed like FIELDS.
     *
     * @return array<string, mixed>
     */
    public function fromPosting($posting): array
    {
        return [
            'posting_category' => $posting->posting_category,
            'zone_id' => $posting->zone_id,
            'posting_state_id' => $posting->state_id,
            'prison' => $posting->prison_id,
            'training_institute_id' => $posting->training_institute_id,
        ];
    }

    /**
     * Whether the location (not just the date) differs between two normalised postings.
     */
    public function locationChanged(array $before, array $after): bool
    {
        foreach (self::FIELDS as $field) {
            if ((string) ($before[$field] ?? '') !== (string) ($after[$field] ?? '')) {
                return true;
            }
        }

        return false;
    }

    /**
     * Map normalised fields to staff_postings columns.
     *
     * @return array<string, mixed>
     */
    public function toPostingColumns(array $normalized): array
    {
        return [
            'posting_category' => $normalized['posting_category'],
            'zone_id' => $normalized['zone_id'],
            'state_id' => $normalized['posting_state_id'],
            'prison_id' => $normalized['prison'],
            'training_institute_id' => $normalized['training_institute_id'],
            'station_name' => $this->label($normalized),
        ];
    }

    /**
     * Human readable station label, e.g. "Kuje, F.C.T." or "Zone B".
     */
    public function label(array $normalized): ?string
    {
        $stateName = fn () => $normalized['posting_state_id']
            ? State::whereKey($normalized['posting_state_id'])->value('state')
            : null;

        return match ($normalized['posting_category'] ?? null) {
            self::HEADQUARTERS => self::HEADQUARTERS_LABEL,
            self::ZONE => ($zone = $normalized['zone_id'] ? Zone::whereKey($normalized['zone_id'])->value('zone') : null)
                ? 'Zone '.$zone
                : null,
            self::STATE => ($s = $stateName()) ? $s.' Command' : null,
            self::CUSTODIAL_CENTER => ($p = $normalized['prison'] ? Prison::whereKey($normalized['prison'])->value('prison_name') : null)
                ? trim($p.(($s = $stateName()) ? ', '.$s : ''))
                : null,
            self::SPECIAL_INSTITUTE => $normalized['training_institute_id']
                ? TrainingInstitute::whereKey($normalized['training_institute_id'])->value('name')
                : null,
            default => null,
        };
    }

    /**
     * Shared validation rules for a posting payload.
     *
     * @return array<string, array<int, string>>
     */
    public static function rules(string $dateField, bool $requireCategory = false): array
    {
        $in = 'in:'.implode(',', self::CATEGORIES);

        return [
            'posting_category' => [$requireCategory ? 'required' : 'nullable', 'string', $in],
            'zone_id' => ['nullable', 'integer', 'exists:zones,id', 'required_if:posting_category,'.self::ZONE],
            'posting_state_id' => ['nullable', 'integer', 'exists:states,id', 'required_if:posting_category,'.self::STATE.','.self::CUSTODIAL_CENTER],
            'prison' => ['nullable', 'integer', 'exists:prisons,id', 'required_if:posting_category,'.self::CUSTODIAL_CENTER],
            'training_institute_id' => ['nullable', 'integer', 'exists:training_institutes,id', 'required_if:posting_category,'.self::SPECIAL_INSTITUTE],
            $dateField => ['nullable', 'date', 'required_with:posting_category'],
        ];
    }

    /**
     * Validator "after" hook: the custodial centre must belong to the chosen state.
     */
    public static function validateCustodialState($validator, array $data): void
    {
        if (($data['posting_category'] ?? null) !== self::CUSTODIAL_CENTER) {
            return;
        }
        if (empty($data['prison']) || empty($data['posting_state_id'])) {
            return;
        }
        $prisonStateId = Prison::whereKey($data['prison'])->value('state_id');
        if ($prisonStateId && (int) $prisonStateId !== (int) $data['posting_state_id']) {
            $validator->errors()->add('prison', 'The selected custodial center is not in the selected state.');
        }
    }

    private function intOrNull($value): ?int
    {
        return $value === null || $value === '' ? null : (int) $value;
    }
}
