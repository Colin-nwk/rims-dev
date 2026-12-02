<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\RolePermissionActionRequest;
use App\Http\Requests\StoreRoleRequest;
use App\Http\Requests\SyncRolePermissionsRequest;
use App\Http\Requests\UpdateRoleRequest;
use App\Models\Role;
use App\Services\AccessControlGuard;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class RoleController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly AccessControlGuard $guard) {}

    /**
     * Relations every role response carries. Scope places are returned as {id, name} so the
     * client can label them without knowing each table's column name.
     *
     * @return array<string, \Closure|string>
     */
    private function relations(): array
    {
        return [
            'permissions' => fn ($query) => $query->select('permissions.id', 'permissions.name', 'permissions.description', 'permissions.group'),
            'prison' => fn ($query) => $query->select('id', 'prison_name as name', 'state_id'),
            'state' => fn ($query) => $query->select('id', 'state as name', 'zone_id'),
            'zone' => fn ($query) => $query->select('id', 'zone as name'),
        ];
    }

    public function index(): JsonResponse
    {
        $this->authorize('role.view');

        $roles = $this->withHolderCounts(Role::query())
            ->with($this->relations())
            ->orderBy('name')
            ->get();

        return $this->successResponse($roles, 'Roles retrieved successfully');
    }

    public function store(StoreRoleRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $this->guard->ensureCanGrantFullAccess($request->user(), (bool) ($validated['scopeless'] ?? false));
        $this->guard->ensureCanGrantPermissions($request->user(), $validated['permissions'] ?? []);

        $role = DB::transaction(function () use ($validated): Role {
            $role = Role::create($validated);
            if (isset($validated['permissions'])) {
                $role->permissions()->sync($validated['permissions']);
            }

            return $role;
        });

        return $this->successResponse($this->present($role), 'Role created successfully', 201);
    }

    public function show(Role $role): JsonResponse
    {
        $this->authorize('role.view');

        return $this->successResponse($this->present($role), 'Role retrieved successfully');
    }

    public function update(UpdateRoleRequest $request, Role $role): JsonResponse
    {
        $validated = $request->validated();
        $this->guard->ensureCanChangeRole($request->user(), $role);
        if (array_key_exists('scopeless', $validated)) {
            $this->guard->ensureCanGrantFullAccess($request->user(), (bool) $validated['scopeless']);
        }
        if (isset($validated['permissions'])) {
            $this->guard->ensureCanGrantPermissions($request->user(), $validated['permissions']);
        }

        DB::transaction(function () use ($role, $validated): void {
            $role->update($validated);
            if (isset($validated['permissions'])) {
                $role->permissions()->sync($validated['permissions']);
            }
        });

        return $this->successResponse($this->present($role), 'Role updated successfully');
    }

    public function destroy(Role $role): JsonResponse
    {
        $this->authorize('role.delete');
        $this->guard->ensureCanChangeRole(request()->user(), $role);

        $role->delete();

        return $this->successResponse(null, 'Role deleted successfully');
    }

    public function syncPermissions(SyncRolePermissionsRequest $request, Role $role): JsonResponse
    {
        $this->guard->ensureCanChangeRole($request->user(), $role);
        $permissionIds = $request->validated('permissions');
        $this->guard->ensureCanGrantPermissions($request->user(), $permissionIds);

        $role->permissions()->sync($permissionIds);

        return $this->successResponse($this->present($role), 'Permissions synced successfully');
    }

    public function attachPermission(RolePermissionActionRequest $request, Role $role): JsonResponse
    {
        $this->guard->ensureCanChangeRole($request->user(), $role);
        $permissionId = (int) $request->validated('permission_id');
        $this->guard->ensureCanGrantPermissions($request->user(), [$permissionId]);

        $role->permissions()->syncWithoutDetaching([$permissionId]);

        return $this->successResponse($this->present($role), 'Permission attached successfully');
    }

    public function detachPermission(RolePermissionActionRequest $request, Role $role): JsonResponse
    {
        $this->guard->ensureCanChangeRole($request->user(), $role);

        $role->permissions()->detach((int) $request->validated('permission_id'));

        return $this->successResponse($this->present($role), 'Permission detached successfully');
    }

    /**
     * How many admin and staff accounts hold each role, so deleting one can warn first.
     */
    private function withHolderCounts(Builder $query): Builder
    {
        return $query->withCount(['users', 'staff']);
    }

    private function present(Role $role): Role
    {
        return $this->withHolderCounts(Role::query())->with($this->relations())->findOrFail($role->getKey());
    }
}
