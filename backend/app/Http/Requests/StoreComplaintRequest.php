<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreComplaintRequest extends FormRequest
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
            'subject' => ['required', 'string', 'max:255'],
            'category' => ['required', 'in:Payroll,Leave,Workplace,IT,Profile Update,Other'],
            'priority' => ['sometimes', 'in:low,medium,high,critical'],
            'message' => ['required', 'string', 'min:10', 'max:5000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'subject.required' => 'Please enter a subject.',
            'subject.max' => 'The subject must be 255 characters or fewer.',
            'category.required' => 'Please choose a category.',
            'category.in' => 'Please choose a valid category.',
            'priority.in' => 'Please choose a valid priority.',
            'message.required' => 'Please describe the issue.',
            'message.min' => 'Please describe the issue in at least 10 characters.',
            'message.max' => 'The description must be 5000 characters or fewer.',
        ];
    }
}
