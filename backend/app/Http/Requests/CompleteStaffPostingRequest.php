<?php

namespace App\Http\Requests;

use App\Models\StaffPosting;
use App\Support\DateOrder;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class CompleteStaffPostingRequest extends FormRequest
{
    /**
     * Check permission before validation runs its database lookups.
     */
    public function authorize(): bool
    {
        return (bool) $this->user()?->can('staff-posting.edit');
    }

    /**
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'end_date' => ['nullable', 'date'],
            'remarks' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'end_date.date' => 'Enter a valid end date',
            'remarks.max' => 'Remarks must not be longer than 1000 characters',
        ];
    }

    /**
     * Only an active posting can be completed, and it cannot end before it started.
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $posting = StaffPosting::find($this->route('staffPosting'));
            if (! $posting) {
                return;
            }

            if ($posting->status !== 'active') {
                $validator->errors()->add('status', 'Only an active posting can be completed.');

                return;
            }

            DateOrder::check(
                $validator,
                ['end_date' => $this->input('end_date') ?: now()->toDateString()],
                $posting->start_date,
                null,
                'End date cannot be before the posting start date',
            );
        });
    }
}
