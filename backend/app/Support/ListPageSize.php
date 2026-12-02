<?php

namespace App\Support;

/**
 * Page size for list endpoints: defaults to 15 and is capped so one request cannot
 * ask for the whole table. Exports page through at the cap.
 */
final class ListPageSize
{
    public const DEFAULT = 15;

    public const MAX = 500;

    /**
     * @param  array<string, mixed>  $filters
     */
    public static function from(array $filters, int $default = self::DEFAULT): int
    {
        $requested = (int) ($filters['per_page'] ?? $default);

        return min(max($requested ?: $default, 1), self::MAX);
    }
}
