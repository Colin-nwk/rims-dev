<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Services\PermissionResolver;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    use ApiResponseTrait;

    /**
     * The signed-in account with its current roles and permissions, read fresh from the
     * database. The frontend refreshes this so role changes apply without signing in again.
     */
    public function session(Request $request, PermissionResolver $resolver)
    {
        $user = $request->user();
        $roles = $resolver->rolesFor($user);

        return $this->successResponse([
            'user' => $user->setRelation('roles', $roles->map->withoutRelations()->values()),
            'roles' => $roles->pluck('slug')->values(),
            'permissions' => $resolver->permissionNames($user),
        ]);
    }

    public function logout(Request $request)
    {
        // Revoke and delete the current access token
        $token = $request->user()->currentAccessToken();

        if ($token instanceof PersonalAccessToken) {
            $token->delete();
        }

        // Clear any related cookies
        Cookie::queue(Cookie::forget('remember_token'));

        return $this->successResponse(null, 'Logged out successfully', 204);
    }
}
