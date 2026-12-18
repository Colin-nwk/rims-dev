<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Models\Staff;
use App\Traits\ApiResponseTrait;
use App\Traits\IssuesAccessTokens;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class StaffAuthController extends Controller
{
    use ApiResponseTrait, IssuesAccessTokens;

    public function login(Request $request)
    {
        $request->validate([
            'service_no' => 'required|string',
            'password' => 'required|string',
        ]);

        $staff = Staff::where('service_no', $request->service_no)->first();

        if (! $this->passwordMatches($staff, $request->password)) {
            return $this->errorResponse('Invalid login details', 422);
        }

        if ($staff->status != 1) {
            return $this->errorResponse('Account is deactivated', 403);
        }

        $this->recordSuccessfulLogin($staff, $request->password);

        $token = $this->issueAccessToken($staff, $request)->plainTextToken;

        return $this->successResponse([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => $staff->load('roles'),
            'roles' => $staff->roles->pluck('slug'),
            'permissions' => $staff->all_permissions,
        ]);
    }

    public function stateLogin(Request $request)
    {
        $request->validate([
            'service_no' => 'required|string',
            'password' => 'required|string',
            'state' => 'required|exists:states,id',
        ]);

        $staff = Staff::where('service_no', $request->service_no)->first();

        if (! $this->passwordMatches($staff, $request->password)) {
            return $this->errorResponse('Invalid login details', 422);
        }

        if ($staff->status != 1) {
            return $this->errorResponse('Account is deactivated', 403);
        }

        if (! $staff->posting_state_id || $staff->posting_state_id != $request->state) {
            return $this->errorResponse('You are not posted to this state', 403);
        }

        $this->recordSuccessfulLogin($staff, $request->password);

        $token = $this->issueAccessToken($staff, $request)->plainTextToken;

        return $this->successResponse([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => $staff->load('roles'),
            'roles' => $staff->roles->pluck('slug'),
            'permissions' => $staff->all_permissions,
        ]);
    }

    public function confirmServiceNumber(Request $request)
    {
        $request->validate([
            'service_no' => 'required|string',
            'file_no' => 'required|string',
            'ippis' => 'required|string',
        ]);

        $staff = Staff::where('service_no', $request->service_no)
            ->where('file_no', $request->file_no)
            ->where('ippis', $request->ippis)
            ->first();

        if (! $staff) {
            return $this->errorResponse('Service number, file number and IPPIS do not match our records.', 404);
        }

        // Most migrated staff already have a password: say so now instead of failing at step 2.
        if ($staff->password) {
            return $this->errorResponse('This account is already set up. Sign in with your service number and password, or use "Forgot password" if you no longer have it.', 409);
        }

        return $this->successResponse([
            'first_name' => $staff->first_name,
            'surname' => $staff->surname,
            'service_no' => $staff->service_no,
        ], 'Staff identity confirmed');
    }

    public function setPassword(Request $request)
    {
        $request->validate([
            'service_no' => 'required|string|exists:staff,service_no',
            'file_no' => 'required|string',
            'ippis' => 'required|string',
            'password' => 'required|string|min:5|confirmed',
        ]);

        $staff = Staff::where('service_no', $request->service_no)
            ->where('file_no', $request->file_no)
            ->where('ippis', $request->ippis)
            ->first();

        if (! $staff) {
            return $this->errorResponse('Service number, file number and IPPIS do not match.', 404);
        }

        if ($staff->password) {
            return $this->errorResponse('This account is already set up. Sign in with your service number and password, or use "Forgot password" if you no longer have it.', 409);
        }

        $staff->update([
            'password' => Hash::make($request->password),
            'status' => 1,
        ]);

        $token = $this->issueAccessToken($staff, $request)->plainTextToken;

        return $this->successResponse([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => $staff,
            'roles' => [],
            'permissions' => [],
        ], 'Password set successfully');
    }

    /**
     * Change password for authenticated staff
     */
    public function changePassword(Request $request)
    {
        $request->validate([
            'current_password' => 'required|string',
            'password' => 'required|string|min:5|confirmed',
        ]);

        $staff = $request->user();

        if (! $staff instanceof \App\Models\Staff) {
            return $this->errorResponse('Unauthorized', 401);
        }

        if (! Hash::check($request->current_password, $staff->password)) {
            return $this->errorResponse('Current password is incorrect', 422);
        }

        $staff->update([
            'password' => Hash::make($request->password),
        ]);

        return $this->successResponse(null, 'Password changed successfully');
    }
}
