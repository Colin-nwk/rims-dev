<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class RolePermissionActionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('role.edit') ?? false;
    }

    public function rules(): array
    {
        return [
            'permission_id' => ['required', 'integer', 'exists:permissions,id'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'permission_id.exists' => 'This permission no longer exists. Refresh and try again.',
        ];
    }
}
