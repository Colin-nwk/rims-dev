<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\AssignUserRoleRequest;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Models\Role;
use App\Models\User;
use App\Services\AccessControlGuard;
use App\Services\ChangeRequestService;
use App\Services\UserService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class UserController extends Controller
{
    use ApiResponseTrait;

    public function __construct(
        private readonly ChangeRequestService $changeRequestService,
        private readonly UserService $userService,
        private readonly AccessControlGuard $guard,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('user.view');

        $filters = $request->only(['search', 'status', 'sort', 'sort_dir', 'per_page']);
        $users = $this->userService->all($filters);

        return response()->json([
            'status' => 'Success',
            'message' => null,
            'data' => $users,
            'meta' => ['status_counts' => $this->userService->statusCounts($filters)],
        ]);
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        try {
            // The change request keeps the hashed password only, never the plain text.
            $data = $request->safe()->only(['name', 'email']);
            $data['password'] = Hash::make($request->validated('password'));

            $changeRequest = $this->changeRequestService->submit(User::class, 'CREATE', $data, $request->user());

            return $this->successResponse($changeRequest, 'User creation request submitted for approval.', 201);
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'We could not submit this user request. Please try again.');
        }
    }

    public function show(User $user): JsonResponse
    {
        $this->authorize('user.view');

        return $this->successResponse($this->userService->find($user->getKey()), 'User retrieved successfully');
    }

    public function update(UpdateUserRequest $request, User $user): JsonResponse
    {
        $data = $request->safe()->only(['name', 'email', 'status']);
        if ($request->filled('password')) {
            $data['password'] = Hash::make($request->validated('password'));
        }

        if ($data === []) {
            throw ValidationException::withMessages(['name' => ['Change at least one field before saving.']]);
        }

        if (($data['status'] ?? 'active') !== 'active') {
            $this->guard->ensureNotSelf($request->user(), $user, 'You cannot deactivate your own account.');
            $this->guard->ensureNotLastSuperAdmin($user, 'status', 'deactivate');
        }

        try {
            $changeRequest = $this->changeRequestService->submit(User::class, 'UPDATE', $data, $request->user(), null, $user->getKey());

            return $this->successResponse($changeRequest, 'User update request submitted for approval.');
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'We could not submit this user request. Please try again.');
        }
    }

    /**
     * Deleting an admin account goes through approval, like creating and editing one.
     */
    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->authorize('user.delete');
        $this->guard->ensureNotSelf($request->user(), $user, 'You cannot delete your own account.');
        $this->guard->ensureNotLastSuperAdmin($user, 'user', 'delete');

        if ($user->changeRequests()->where('type', 'DELETE')->where('status', 'PENDING')->exists()) {
            return $this->errorResponse('A request to delete this user is already waiting for approval.', 409);
        }

        try {
            $changeRequest = $this->changeRequestService->submit(
                User::class,
                'DELETE',
                ['name' => $user->name, 'email' => $user->email],
                $request->user(),
                null,
                $user->getKey(),
            );

            return $this->successResponse($changeRequest, 'User deletion request submitted for approval.', 202);
        } catch (\Exception $e) {
            return $this->exceptionResponse($e, 'We could not submit this deletion request. Please try again.');
        }
    }

    public function assignRole(AssignUserRoleRequest $request, User $user): JsonResponse
    {
        $this->guard->ensureNotSelf($request->user(), $user, 'You cannot change your own roles. Ask another administrator.');
        $role = Role::query()->findOrFail($request->validated('role_id'));
        $this->guard->ensureCanAssignRole($request->user(), $role);

        $user->assignRole($role->getKey());

        return $this->successResponse($this->userService->find($user->getKey()), 'Role assigned successfully');
    }

    public function removeRole(Request $request, User $user, Role $role): JsonResponse
    {
        $this->authorize('user.edit');
        $this->guard->ensureNotSelf($request->user(), $user, 'You cannot change your own roles. Ask another administrator.');
        abort_unless($user->roles()->whereKey($role->getKey())->exists(), 404, 'This user does not have that role.');
        $this->guard->ensureCanAssignRole($request->user(), $role);
        if ($role->slug === AccessControlGuard::SUPER_ADMIN_SLUG) {
            $this->guard->ensureNotLastSuperAdmin($user, 'role', 'remove the role from');
        }

        $user->removeRole($role->getKey());

        return $this->successResponse($this->userService->find($user->getKey()), 'Role removed successfully');
    }
}
