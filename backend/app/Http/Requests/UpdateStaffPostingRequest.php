<?php

namespace App\Http\Requests;

use App\Models\StaffPosting;
use App\Services\PostingResolver;
use App\Support\DateOrder;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class UpdateStaffPostingRequest extends FormRequest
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
            ...PostingResolver::rules('start_date'),
            'station_location' => ['nullable', 'string', 'max:255'],
            'start_date' => ['sometimes', 'required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'status' => ['sometimes', 'required', 'string', 'in:active,completed,terminated'],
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
        $validator->after(function (Validator $v): void {
            PostingResolver::validateCustodialState($v, $this->all());

            $posting = StaffPosting::find($this->route('staff_posting'));
            if ($posting) {
                DateOrder::check($v, $this->all(), $posting->start_date, $posting->end_date);
            }
        });
    }
}
