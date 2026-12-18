<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\ChangeOwnPasswordRequest;
use App\Models\User;
use App\Traits\ApiResponseTrait;
use App\Traits\IssuesAccessTokens;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserAuthController extends Controller
{
    use ApiResponseTrait, IssuesAccessTokens;

    public function login(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
        ]);

        $user = User::where('email', $request->email)->first();

        if (! $this->passwordMatches($user, $request->password)) {
            return $this->errorResponse('Invalid login details', 422);
        }

        if ($user->status !== 'active') {
            return $this->errorResponse('Account is deactivated', 403);
        }

        $this->recordSuccessfulLogin($user, $request->password);

        $token = $this->issueAccessToken($user, $request)->plainTextToken;

        return $this->successResponse([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => $user->load('roles'),
            'roles' => $user->roles->pluck('slug'),
            'permissions' => $user->all_permissions,
        ]);
    }

    /**
     * Signed-in administrator changes their own password.
     */
    public function changePassword(ChangeOwnPasswordRequest $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return $this->errorResponse('Only administrator accounts can use this endpoint.', 403);
        }

        // The model's "hashed" cast hashes the new password
        $user->update(['password' => $request->validated('password')]);

        return $this->successResponse(null, 'Password changed successfully.');
    }
}
