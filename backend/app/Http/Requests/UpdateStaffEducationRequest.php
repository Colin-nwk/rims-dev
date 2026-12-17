<?php

namespace App\Http\Requests;

use App\Models\StaffEducation;
use App\Support\DateOrder;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class UpdateStaffEducationRequest extends FormRequest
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
            'service_no' => ['sometimes', 'string', 'exists:staff,service_no'],
            'institution' => ['sometimes', 'string', 'max:255'],
            'course' => ['nullable', 'string', 'max:255'],
            'type' => ['sometimes', 'string', 'max:255'],
            'start_date' => ['sometimes', 'date', 'before_or_equal:today'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'url' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'], // 5MB max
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
            'service_no.exists' => 'The specified service number does not exist',
            'end_date.after_or_equal' => 'End date must be on or after the start date',
            'url.mimes' => 'Certificate must be a PDF, JPG, JPEG, or PNG file',
            'url.max' => 'Certificate file size must not exceed 5MB',
            'start_date.before_or_equal' => 'Start date cannot be in the future',
        ];
    }

    /**
     * Check the date pair against the stored record when only one date changes.
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $v): void {
            $education = $this->route('staff_education');
            if ($education instanceof StaffEducation) {
                DateOrder::check($v, $this->all(), $education->start_date, $education->end_date);
            }
        });
    }
}
