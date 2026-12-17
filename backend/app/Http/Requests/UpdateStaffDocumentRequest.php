<?php

namespace App\Http\Requests;

use App\Models\StaffDocument;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateStaffDocumentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'service_no' => ['sometimes', 'string', 'exists:staff,service_no'],
            'document_type' => ['sometimes', 'string', Rule::in(StaffDocument::DOCUMENT_TYPES)],
            'document_name' => ['sometimes', 'string', 'max:255'],
            'file' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:10240'], // 10MB max
            'notes' => ['nullable', 'string', 'max:1000'],
            'expires_at' => ['nullable', 'date', 'after:today'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'service_no.exists' => 'The specified service number does not exist',
            'document_type.in' => 'Invalid document type selected',
            'file.mimes' => 'Document must be a PDF, JPG, JPEG, or PNG file',
            'file.max' => 'Document file size must not exceed 10MB',
            'expires_at.after' => 'Expiry date must be in the future',
        ];
    }
}
