<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class MarkComplaintReadRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return [
            'last_message_id' => ['required', 'integer', 'min:1'],
        ];
    }
}
