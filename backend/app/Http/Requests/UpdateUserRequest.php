<?php

namespace App\Http\Requests;

use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class UpdateUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('user.edit') ?? false;
    }

    public function rules(): array
    {
        /** @var User $user */
        $user = $this->route('user');

        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'string', 'lowercase', 'email', 'max:255', Rule::unique(User::class, 'email')->ignore($user->getKey())],
            'status' => ['sometimes', 'string', Rule::in(array_keys(User::STATUS_REVERSE_MAP))],
            // An empty password means "keep the current one".
            'password' => ['nullable', 'confirmed', Password::min(5)],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'email.unique' => 'Another admin account already uses this email address.',
            'email.lowercase' => 'Use lowercase letters in the email address.',
            'password.confirmed' => 'The two passwords do not match.',
        ];
    }
}
