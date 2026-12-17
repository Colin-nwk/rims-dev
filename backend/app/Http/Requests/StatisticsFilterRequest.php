<?php

namespace App\Http\Requests;

use App\Services\StatisticsService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Filters shared by every statistics endpoint. Access is checked by the route's can:staff.view.
 */
class StatisticsFilterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $maxYear = (int) now()->year + 1;

        return [
            'section' => ['sometimes', 'nullable', Rule::in(StatisticsService::SECTIONS)],
            'state_of_origin' => ['nullable', 'string', 'max:100'],
            'posting_category' => ['nullable', 'string', 'in:headquarters,zone,state,custodial_center,special_institute,none'],
            'posting_state_id' => ['nullable', 'string', 'max:100'],
            'assigned_state' => ['nullable', 'string', 'max:100'],
            'sex' => ['nullable', 'string', 'max:30'],
            'present_rank' => ['nullable', 'string', 'max:100'],
            'initial_rank' => ['nullable', 'string', 'max:100'],
            'level' => ['nullable', 'integer', 'between:1,30'],
            'department' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'integer'],
            'directorate_id' => ['nullable', 'integer', 'min:1'],
            'staff_status_id' => ['nullable', 'integer', 'min:1'],
            'work_distribution_id' => ['nullable', 'integer', 'min:1'],
            'training_institute_id' => ['nullable', 'integer', 'min:1'],
            'prison' => ['nullable', 'string', 'max:255'],
            'lga' => ['nullable', 'string', 'max:100'],
            'zone_id' => ['nullable', 'integer', 'min:1'],
            'zone' => ['nullable', 'string', 'max:10'],
            'age_range' => ['nullable', 'string', 'regex:/^(\d{1,3}-\d{1,3}|\d{1,3}\+|(under|less|<)[\s-]*\d{1,3}|(above|>)\s*\d{1,3})$/i'],
            'year_from' => ['nullable', 'integer', 'between:1900,'.$maxYear],
            'year_to' => ['nullable', 'integer', 'between:1900,'.$maxYear, 'gte:year_from'],
            'marital_status' => ['nullable', 'string', 'max:50'],
            'verification_status' => ['nullable', 'string', 'max:30'],
            'document_type' => ['nullable', 'string', 'max:100'],
        ];
    }

    public function messages(): array
    {
        return [
            'year_to.gte' => 'Appointment Year To must be the same as or later than Appointment Year From.',
            'age_range.regex' => 'Choose an age range from the list.',
            'posting_category.in' => 'Choose a posting from the list.',
        ];
    }

    /**
     * The validated filters, without empty values or the section name.
     *
     * @return array<string, mixed>
     */
    public function filters(): array
    {
        return array_filter(
            collect($this->validated())->except('section')->all(),
            fn ($value): bool => $value !== null && $value !== '',
        );
    }
}
