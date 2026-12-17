<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class BulkChangeRequestActionRequest extends FormRequest
{
    /**
     * Most requests one bulk call may act on.
     */
    public const MAX_IDS = 100;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * The reason is only required on the bulk reject route.
     *
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        $rules = [
            'ids' => ['required', 'array', 'min:1', 'max:'.self::MAX_IDS],
            'ids.*' => ['integer', 'distinct'],
        ];

        if ($this->routeIs('change-requests.bulk-reject')) {
            $rules['reason'] = ['required', 'string', 'min:10', 'max:500'];
        }

        return $rules;
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'ids.required' => 'Select at least one request.',
            'ids.max' => 'You can act on at most '.self::MAX_IDS.' requests at a time.',
            'reason.required' => 'Please give a reason for rejecting these requests.',
            'reason.min' => 'Please provide a more detailed reason (at least 10 characters).',
            'reason.max' => 'The rejection reason must be 500 characters or fewer.',
        ];
    }
}
