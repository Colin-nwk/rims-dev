<?php

namespace App\Http\Requests;

use App\Traits\NormalizesRoleScope;
use Illuminate\Foundation\Http\FormRequest;

class UpdateRoleRequest extends FormRequest
{
    use NormalizesRoleScope;

    public function authorize(): bool
    {
        return $this->user()?->can('role.edit') ?? false;
    }

    protected function prepareForValidation(): void
    {
        $this->normalizeRoleScope();
    }

    public function rules(): array
    {
        return [
            'name' => 'string|max:255',
            'slug' => 'prohibited',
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
            'slug.prohibited' => 'A role\'s slug cannot be changed after it is created.',
        ];
    }
}
