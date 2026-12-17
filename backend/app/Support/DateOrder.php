<?php

namespace App\Support;

use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Validator;

/**
 * Edit forms send only the fields that changed, so `after_or_equal:start_date` has nothing
 * to compare when only one date is sent. This checks the pair using the stored value for
 * whichever date was not sent.
 */
final class DateOrder
{
    /**
     * @param  array<string, mixed>  $input
     */
    public static function check(
        Validator $validator,
        array $input,
        mixed $storedStart,
        mixed $storedEnd,
        string $message = 'End date must be on or after the start date',
    ): void {
        $sentStart = array_key_exists('start_date', $input);
        $sentEnd = array_key_exists('end_date', $input);

        if ((! $sentStart && ! $sentEnd) || $validator->errors()->hasAny(['start_date', 'end_date'])) {
            return;
        }

        $start = self::toDate($sentStart ? $input['start_date'] : $storedStart);
        $end = self::toDate($sentEnd ? $input['end_date'] : $storedEnd);

        if ($start && $end && $end->lt($start)) {
            $validator->errors()->add($sentEnd ? 'end_date' : 'start_date', $message);
        }
    }

    public static function toDate(mixed $value): ?CarbonInterface
    {
        if ($value instanceof CarbonInterface) {
            return $value->copy()->startOfDay();
        }

        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return Carbon::parse($value)->startOfDay();
        } catch (\Throwable) {
            return null;
        }
    }
}
