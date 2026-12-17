<?php

namespace App\Services;

use App\Models\User;
use Exception;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UserService extends BaseService
{
    private const MAX_PER_PAGE = 100;

    /** Filters the admin users list accepts. */
    private const LIST_FILTERS = ['search', 'status', 'sort', 'sort_dir'];

    public function __construct(private readonly AccessControlGuard $guard) {}

    /**
     * Create User locally (direct)
     */
    public function create(array $data)
    {
        $data['password'] = $this->hashPassword($data['password']);

        return User::create($data);
    }

    /**
     * Update User direct
     */
    public function update($id, array $data)
    {
        $user = $this->find($id);
        if (isset($data['password'])) {
            $data['password'] = $this->hashPassword($data['password']);
        }
        if (isset($data['status']) && $data['status'] !== 'active') {
            $this->guard->ensureNotLastSuperAdmin($user, 'status', 'deactivate');
        }
        $user->update($data);

        return $user;
    }

    /**
     * Change requests store the password already hashed (never in plain text), so only hash
     * values that are not hashed yet. Hashing a hash would make the real password unusable.
     */
    private function hashPassword(string $password): string
    {
        return Hash::isHashed($password) ? $password : Hash::make($password);
    }

    /**
     * Remove the account together with its role assignments and sign-in tokens, which are
     * polymorphic and would otherwise be left behind.
     */
    public function delete($id)
    {
        $user = $this->find($id);
        $this->guard->ensureNotLastSuperAdmin($user, 'user', 'delete');

        return DB::transaction(function () use ($user): bool {
            $user->roles()->detach();
            $user->tokens()->delete();

            return (bool) $user->delete();
        });
    }

    public function find($id)
    {
        return User::query()->with($this->roleColumns())->findOrFail($id);
    }

    /**
     * One page of admin users with the role fields the list shows, plus whether each
     * account already has a change waiting for approval.
     */
    public function all(array $filters = []): LengthAwarePaginator
    {
        $perPage = min(max((int) ($filters['per_page'] ?? 15), 1), self::MAX_PER_PAGE);

        return User::query()
            ->with($this->roleColumns())
            ->withExists(['changeRequests as has_pending_change' => fn ($query) => $query->where('status', 'PENDING')])
            ->filter(Arr::only($filters, self::LIST_FILTERS))
            ->paginate($perPage);
    }

    public function allWithRelationships(array $filters = [])
    {
        return $this->all($filters);
    }

    /**
     * Accounts per status for the current search (ignoring the status filter itself), so
     * the summary cards cover every page, not just the one on screen.
     *
     * @return array{active: int, inactive: int, suspended: int}
     */
    public function statusCounts(array $filters = []): array
    {
        $counts = User::query()
            ->filter(Arr::only($filters, ['search']))
            ->reorder()
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->toBase()
            ->pluck('aggregate', 'status');

        return collect(User::STATUS_MAP)
            ->mapWithKeys(fn (string $label, int $value): array => [$label => (int) ($counts[$value] ?? 0)])
            ->all();
    }

    /**
     * Execute Change Request
     */
    public function executeRequest($request)
    {
        $data = $request->data;

        return match ($request->type) {
            'CREATE' => $this->create($data),
            'UPDATE' => $this->update($request->model_id, $data),
            'DELETE' => $this->delete($request->model_id),
            default => throw new Exception('Invalid request type: '.$request->type),
        };
    }

    /** @return array<string, \Closure> */
    private function roleColumns(): array
    {
        return ['roles' => fn ($query) => $query->select('roles.id', 'roles.name', 'roles.slug', 'roles.scopeless', 'roles.prison_id', 'roles.state_id', 'roles.zone_id')];
    }
}
