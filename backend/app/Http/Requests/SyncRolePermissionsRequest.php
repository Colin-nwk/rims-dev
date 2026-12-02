<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class SyncRolePermissionsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('role.edit') ?? false;
    }

    public function rules(): array
    {
        return [
            // present (not required) so a role can be left with no permissions at all
            'permissions' => ['present', 'array'],
            'permissions.*' => ['integer', 'distinct', 'exists:permissions,id'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'permissions.present' => 'Send the list of permissions for this role (it may be empty).',
            'permissions.*.exists' => 'One of the selected permissions no longer exists. Refresh and try again.',
        ];
    }
}
