<?php

namespace App\Http\Requests;

use App\Traits\NormalizesRoleScope;
use Illuminate\Foundation\Http\FormRequest;

class StoreRoleRequest extends FormRequest
{
    use NormalizesRoleScope;

    public function authorize(): bool
    {
        return $this->user()?->can('role.create') ?? false;
    }

    protected function prepareForValidation(): void
    {
        $this->normalizeRoleScope();
    }

    public function rules(): array
    {
        return [
            'name' => 'required|string|max:255',
            'slug' => ['required', 'string', 'max:255', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', 'unique:roles,slug'],
            'prison_id' => 'nullable|exists:prisons,id',
            'state_id' => 'nullable|exists:states,id',
            'zone_id' => 'nullable|exists:zones,id',
            'scopeless' => 'boolean',
            'permissions' => 'array',
            'permissions.*' => 'integer|distinct|exists:permissions,id',
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'slug.regex' => 'Use lowercase letters, numbers and single hyphens only (for example finance-admin).',
            'slug.unique' => 'Another role already uses this slug.',
        ];
    }
}
