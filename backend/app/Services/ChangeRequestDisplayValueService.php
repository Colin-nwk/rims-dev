<?php

namespace App\Services;

use App\Models\ChangeRequest;
use App\Models\Directorate;
use App\Models\Level;
use App\Models\Prison;
use App\Models\Ranking;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\StaffPosting;
use App\Models\State;
use App\Models\Status;
use App\Models\TrainingInstitute;
use App\Models\User;
use App\Models\WorkDistribution;
use App\Models\Zone;

class ChangeRequestDisplayValueService
{
    /**
     * Map flattened field suffix → [Model class FQCN, label column].
     *
     * @var array<string, array{0: class-string, 1: string}>
     */
    protected const SIMPLE_FK_MAP = [
        'posting_state_id' => [State::class, 'state'],
        'state_id' => [State::class, 'state'],
        'prison_id' => [Prison::class, 'prison_name'],
        // Legacy keys that may still appear on change requests submitted before the posting overhaul.
        'assigned_state' => [State::class, 'state'],
        'initial_command' => [State::class, 'state'],
        'present_command' => [State::class, 'state'],
        'prison' => [Prison::class, 'prison_name'],
        'initial_rank' => [Ranking::class, 'title'],
        'present_rank' => [Ranking::class, 'title'],
        'zone_id' => [Zone::class, 'zone'],
        'work_distribution_id' => [WorkDistribution::class, 'name'],
        'training_institute_id' => [TrainingInstitute::class, 'name'],
        'directorate_id' => [Directorate::class, 'name'],
        'staff_status_id' => [Status::class, 'name'],
    ];

    /**
     * Human labels for staff posting categories.
     *
     * @var array<string, string>
     */
    protected const POSTING_CATEGORY_LABELS = [
        'headquarters' => 'National Headquarters',
        'zone' => 'Zonal Command',
        'state' => 'State Command',
        'custodial_center' => 'Custodial Center',
        'special_institute' => 'Special Institute',
    ];

    /**
     * Human labels for staff document type codes.
     *
     * @var array<string, string>
     */
    protected const DOCUMENT_TYPE_LABELS = [
        'birth_certificate' => 'Birth Certificate',
        'confirmation_certificate' => 'Confirmation Certificate',
        'national_id' => 'National ID',
        'passport' => 'Passport',
        'appointment_letter' => 'Appointment Letter',
        'promotion_letter' => 'Promotion Letter',
        'transfer_letter' => 'Transfer Letter',
        'service_file' => 'Service File',
        'other' => 'Other',
    ];

    /**
     * Resolved labels from simple FK lookups keyed "ModelClass\@column:id".
     *
     * @var array<string, string|null>
     */
    protected array $labelCache = [];

    /**
     * Pass $modelPayload when the caller already has presentModel()'s result, to avoid serialising the model twice.
     *
     * @param  array<string, mixed>|null  $modelPayload
     * @return array{data_ui: array<string, string|null>, model_ui: array<string, string|null>}
     */
    public function mapsFor(ChangeRequest $changeRequest, ?array $modelPayload = null): array
    {
        $modelType = (string) $changeRequest->model_type;
        $data = is_array($changeRequest->data) ? $changeRequest->data : [];
        $modelPayload ??= $this->modelPayload($changeRequest);

        return [
            'data_ui' => $this->buildResolvedFlat($modelType, $data),
            'model_ui' => $this->buildResolvedFlat($modelType, $modelPayload),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, string|null>
     */
    public function buildResolvedFlat(string $modelType, array $payload): array
    {
        $flat = $this->flattenData($payload);
        $this->warmCachesForFlat($flat);
        $resolved = [];

        foreach ($flat as $dotKey => $value) {
            $suffix = $this->lastSegment($dotKey);
            $label = $this->resolveValue($suffix, $dotKey, $value, $flat, $modelType);
            if ($label !== null) {
                $resolved[$dotKey] = $label;
            }
        }

        return $resolved;
    }

    /**
     * Load every label a page of change requests needs in one query per lookup table,
     * so mapsFor() only reads from the cache afterwards.
     *
     * @param  iterable<ChangeRequest>  $changeRequests
     * @param  array<int, array<string, mixed>|null>  $modelPayloads  presentModel() results keyed by change request id
     */
    public function warmForRequests(iterable $changeRequests, array $modelPayloads = []): void
    {
        $flatsByModelType = [];

        foreach ($changeRequests as $changeRequest) {
            $modelType = (string) $changeRequest->model_type;
            $data = is_array($changeRequest->data) ? $changeRequest->data : [];
            $payload = array_key_exists($changeRequest->id, $modelPayloads)
                ? ($modelPayloads[$changeRequest->id] ?? [])
                : $this->modelPayload($changeRequest);

            $flatsByModelType[$modelType][] = $this->flattenData($data);
            $flatsByModelType[$modelType][] = $this->flattenData($payload);
        }

        if ($flatsByModelType === []) {
            return;
        }

        $this->warmCachesForFlats(array_merge(...array_values($flatsByModelType)));
        $this->warmLevelLabels($flatsByModelType[Staff::class] ?? []);
        $this->warmMorphPairLabels($flatsByModelType[StaffDocument::class] ?? [], 'verifier_id', 'verifier_type');
        $this->warmMorphPairLabels($flatsByModelType[StaffPosting::class] ?? [], 'created_by_id', 'created_by_type');
    }

    protected function modelPayload(ChangeRequest $changeRequest): array
    {
        return $this->presentModel($changeRequest) ?? [];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    protected function flattenData(array $data, string $prefix = ''): array
    {
        $result = [];

        foreach ($data as $key => $value) {
            $newKey = $prefix !== '' ? $prefix.'.'.$key : (string) $key;

            if (is_array($value)) {
                if ($value === []) {
                    $result[$newKey] = $value;
                } elseif ($this->isAssocArray($value)) {
                    $result = array_merge($result, $this->flattenData($value, $newKey));
                } else {
                    $result[$newKey] = $value;
                }
            } elseif ($value instanceof \DateTimeInterface) {
                $result[$newKey] = $value;
            } else {
                $result[$newKey] = $value;
            }
        }

        return $result;
    }

    /**
     * Bulk-load FK labels referenced in a flattened payload.
     *
     * @param  array<string, mixed>  $flat
     */
    protected function warmCachesForFlat(array $flat): void
    {
        $this->warmCachesForFlats([$flat]);
    }

    /**
     * Bulk-load FK labels referenced across several flattened payloads.
     *
     * @param  array<int, array<string, mixed>>  $flats
     */
    protected function warmCachesForFlats(array $flats): void
    {
        /** @var array<string, array<int, true>> $idsGrouped */
        $idsGrouped = [];

        foreach ($flats as $flat) {
            foreach ($flat as $dotKey => $value) {
                $suffix = $this->lastSegment($dotKey);
                if (! isset(self::SIMPLE_FK_MAP[$suffix])) {
                    continue;
                }
                $id = $this->normalizeId($value);
                if ($id === null) {
                    continue;
                }
                [$fqcn, $column] = self::SIMPLE_FK_MAP[$suffix];
                $idsGrouped[$fqcn.'@'.$column][$id] = true;
            }
        }

        foreach ($idsGrouped as $bucketKey => $idSet) {
            [$fqcn, $column] = explode('@', $bucketKey, 2);
            /** @var class-string $fqcnClass */
            $fqcnClass = $fqcn;
            $columnName = $column;

            $missingIds = array_values(array_filter(
                array_keys($idSet),
                fn (string|int $id) => ! isset($this->labelCache[$this->simpleFkCacheKey($fqcnClass, $columnName, (int) $id)])
            ));

            if ($missingIds === []) {
                continue;
            }

            /** @phpstan-ignore-next-line */
            $labels = $fqcnClass::query()
                ->whereKey($missingIds)
                ->pluck($columnName, 'id');

            foreach ($missingIds as $id) {
                $cacheKey = $this->simpleFkCacheKey($fqcnClass, $columnName, (int) $id);
                /** @var mixed $raw */
                $raw = $labels->get((int) $id);
                $this->labelCache[$cacheKey] = $raw !== null ? (string) $raw : null;
            }
        }
    }

    /**
     * @param  array<string, mixed>  $flat
     */
    protected function resolveValue(
        string $suffix,
        string $dotKey,
        mixed $value,
        array $flat,
        string $modelType,
    ): ?string {
        if ($suffix === 'verifier_id') {
            if ($modelType !== StaffDocument::class) {
                return null;
            }

            return $this->resolveMorphPairLabel($dotKey, $value, $flat, 'verifier_id', 'verifier_type');
        }

        if ($suffix === 'created_by_id') {
            if ($modelType !== StaffPosting::class) {
                return null;
            }

            return $this->resolveMorphPairLabel($dotKey, $value, $flat, 'created_by_id', 'created_by_type');
        }

        if ($suffix === 'posting_category') {
            return self::POSTING_CATEGORY_LABELS[(string) $value] ?? null;
        }

        $plainLabel = $this->resolvePlainValue($suffix, $value, $modelType);
        if ($plainLabel !== null) {
            return $plainLabel;
        }

        if (! isset(self::SIMPLE_FK_MAP[$suffix])) {
            return null;
        }

        $id = $this->normalizeId($value);

        if ($id === null) {
            return null;
        }

        [$fqcn, $column] = self::SIMPLE_FK_MAP[$suffix];
        $cacheKey = $this->simpleFkCacheKey($fqcn, $column, $id);

        if (! isset($this->labelCache[$cacheKey])) {
            /** @phpstan-ignore-next-line */
            $label = $fqcn::query()->whereKey($id)->value($column);
            $this->labelCache[$cacheKey] = $label !== null ? (string) $label : null;
        }

        $label = $this->labelCache[$cacheKey];

        if ($label === null) {
            return 'Unknown (#'.$id.')';
        }

        return $label;
    }

    /**
     * Labels for coded values that are not foreign keys (flags, statuses, type codes, sizes).
     */
    protected function resolvePlainValue(string $suffix, mixed $value, string $modelType): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (str_starts_with($suffix, 'is_')) {
            return $this->booleanLabel($value);
        }

        if ($suffix === 'password' && $modelType === User::class) {
            return 'Changed (hidden)';
        }

        if ($suffix === 'status') {
            if ($modelType === Staff::class) {
                return match ((string) $value) {
                    '1', 'true' => 'Active',
                    '0', 'false' => 'Inactive',
                    default => null,
                };
            }

            return is_string($value) ? ucfirst(strtolower($value)) : null;
        }

        if ($suffix === 'level' && $modelType === Staff::class) {
            $levelNumber = $this->normalizeId($value);
            if ($levelNumber === null) {
                return null;
            }
            $cacheKey = Level::class.'@level_number:'.$levelNumber;
            if (! array_key_exists($cacheKey, $this->labelCache)) {
                $label = Level::query()->where('level_number', $levelNumber)->value('level');
                $this->labelCache[$cacheKey] = $label !== null ? (string) $label : null;
            }

            return $this->labelCache[$cacheKey] ?? 'Level '.$levelNumber;
        }

        if ($suffix === 'document_type') {
            return self::DOCUMENT_TYPE_LABELS[(string) $value] ?? null;
        }

        if ($suffix === 'verification_status' && is_string($value)) {
            return ucfirst(strtolower($value));
        }

        if ($suffix === 'file_size' && is_numeric($value)) {
            return $this->humanFileSize((int) $value);
        }

        return null;
    }

    protected function booleanLabel(mixed $value): ?string
    {
        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        return match (strtolower((string) $value)) {
            '1', 'true', 'yes', 'on' => 'Yes',
            '0', 'false', 'no', 'off' => 'No',
            default => null,
        };
    }

    protected function humanFileSize(int $bytes): string
    {
        if ($bytes < 1024) {
            return $bytes.' B';
        }

        $kilobytes = $bytes / 1024;
        if ($kilobytes < 1024) {
            return round($kilobytes, 1).' KB';
        }

        return round($kilobytes / 1024, 1).' MB';
    }

    /**
     * The current model as an array, with posting keys aliased to the names change requests use
     * (posting_state_id / prison) so before/after comparisons line up.
     *
     * @return array<string, mixed>|null
     */
    public function presentModel(ChangeRequest $changeRequest): ?array
    {
        $model = $changeRequest->model;

        if (! $model instanceof \Illuminate\Database\Eloquent\Model) {
            return is_array($model) ? $model : null;
        }

        $payload = $model->toArray();

        if ($model instanceof StaffPosting) {
            $payload['posting_state_id'] = $model->state_id;
            $payload['prison'] = $model->prison_id;
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $flat
     */
    protected function resolveMorphPairLabel(
        string $dotKey,
        mixed $value,
        array $flat,
        string $idFieldName,
        string $typeFieldName,
    ): ?string {
        if ($dotKey !== $idFieldName && ! str_ends_with($dotKey, '.'.$idFieldName)) {
            return null;
        }

        $id = $this->normalizeId($value);

        if ($id === null) {
            return null;
        }

        $prefix = $dotKey === $idFieldName
            ? ''
            : substr($dotKey, 0, (int) strrpos($dotKey, '.'.$idFieldName));

        $typeKey = $prefix !== ''
            ? $prefix.'.'.$typeFieldName
            : $typeFieldName;

        $type = $flat[$typeKey] ?? null;

        if (! is_string($type) || $type === '') {
            return 'Unknown (#'.$id.')';
        }

        if ($type !== User::class && $type !== Staff::class) {
            return 'Unknown (#'.$id.')';
        }

        $cacheKey = $this->personCacheKey($type, $id);
        if (! array_key_exists($cacheKey, $this->labelCache)) {
            $this->loadPersonLabels($type, [$id]);
        }

        return $this->labelCache[$cacheKey] ?? 'Unknown (#'.$id.')';
    }

    /**
     * Bulk-load names for "<field>_id" + "<field>_type" pairs (verifier, created_by) across payloads.
     *
     * @param  array<int, array<string, mixed>>  $flats
     */
    protected function warmMorphPairLabels(array $flats, string $idFieldName, string $typeFieldName): void
    {
        /** @var array<class-string, array<int, true>> $idsByType */
        $idsByType = [];

        foreach ($flats as $flat) {
            foreach ($flat as $dotKey => $value) {
                if ($dotKey !== $idFieldName && ! str_ends_with($dotKey, '.'.$idFieldName)) {
                    continue;
                }
                $id = $this->normalizeId($value);
                if ($id === null) {
                    continue;
                }
                $typeKey = substr($dotKey, 0, -strlen($idFieldName)).$typeFieldName;
                $type = $flat[$typeKey] ?? null;
                if (($type === User::class || $type === Staff::class)
                    && ! array_key_exists($this->personCacheKey($type, $id), $this->labelCache)) {
                    $idsByType[$type][$id] = true;
                }
            }
        }

        foreach ($idsByType as $type => $idSet) {
            $this->loadPersonLabels($type, array_keys($idSet));
        }
    }

    /**
     * @param  class-string  $type
     * @param  array<int, int>  $ids
     */
    protected function loadPersonLabels(string $type, array $ids): void
    {
        $labels = [];

        if ($type === User::class) {
            $labels = User::query()->whereKey($ids)->pluck('name', 'id')->all();
        } elseif ($type === Staff::class) {
            Staff::query()
                ->whereKey($ids)
                ->get(['id', 'first_name', 'surname', 'service_no'])
                ->each(function (Staff $staff) use (&$labels) {
                    $composed = trim(implode(' ', array_filter([$staff->first_name, $staff->surname])))
                        .($staff->service_no !== null && $staff->service_no !== '' ? ' ('.$staff->service_no.')' : '');
                    $labels[$staff->id] = $composed !== '' ? $composed : null;
                });
        }

        foreach ($ids as $id) {
            $label = $labels[$id] ?? null;
            $this->labelCache[$this->personCacheKey($type, $id)] = $label !== null ? (string) $label : null;
        }
    }

    /**
     * Bulk-load staff level labels (stored by level number) across payloads.
     *
     * @param  array<int, array<string, mixed>>  $flats
     */
    protected function warmLevelLabels(array $flats): void
    {
        $levelNumbers = [];

        foreach ($flats as $flat) {
            foreach ($flat as $dotKey => $value) {
                if ($this->lastSegment($dotKey) !== 'level') {
                    continue;
                }
                $levelNumber = $this->normalizeId($value);
                if ($levelNumber !== null && ! array_key_exists(Level::class.'@level_number:'.$levelNumber, $this->labelCache)) {
                    $levelNumbers[$levelNumber] = true;
                }
            }
        }

        if ($levelNumbers === []) {
            return;
        }

        $labels = Level::query()->whereIn('level_number', array_keys($levelNumbers))->pluck('level', 'level_number');

        foreach (array_keys($levelNumbers) as $levelNumber) {
            $label = $labels->get($levelNumber);
            $this->labelCache[Level::class.'@level_number:'.$levelNumber] = $label !== null ? (string) $label : null;
        }
    }

    /**
     * @param  class-string  $type
     */
    protected function personCacheKey(string $type, int $id): string
    {
        return 'person:'.$type.':'.$id;
    }

    /**
     * @param  class-string  $fqcn
     */
    protected function simpleFkCacheKey(string $fqcn, string $column, int $id): string
    {
        return $fqcn.'@'.$column.':'.$id;
    }

    protected function normalizeId(mixed $value): ?int
    {
        if (is_int($value)) {
            return $value;
        }

        if (is_string($value) && ctype_digit($value)) {
            return (int) $value;
        }

        return null;
    }

    protected function lastSegment(string $dotKey): string
    {
        $parts = explode('.', $dotKey);

        return end($parts) ?: $dotKey;
    }

    /**
     * @param  array<string, mixed>  $array
     */
    protected function isAssocArray(array $array): bool
    {
        return array_keys($array) !== range(0, count($array) - 1);
    }
}
