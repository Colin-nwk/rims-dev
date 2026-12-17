<?php

namespace App\Http\Requests;

use App\Services\PostingResolver;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class StoreStaffPostingRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'service_no' => ['required', 'string', 'exists:staff,service_no'],
            ...PostingResolver::rules('start_date', requireCategory: true),
            'start_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'status' => ['required', 'string', 'in:active,completed,terminated'],
            'reason' => ['nullable', 'string', 'max:500'],
            'remarks' => ['nullable', 'string'],
        ];
    }

    /**
     * Get custom error messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'service_no.required' => 'Service number is required',
            'service_no.exists' => 'The specified service number does not exist',
            'posting_category.required' => 'Select where the staff member is posted',
            'start_date.required' => 'Start date is required',
            'end_date.after_or_equal' => 'End date must be on or after the start date',
            'status.in' => 'Status must be one of: active, completed, terminated',
        ];
    }

    /**
     * Ensure a custodial centre belongs to the chosen state.
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(fn (Validator $v) => PostingResolver::validateCustodialState($v, $this->all()));
    }
}
