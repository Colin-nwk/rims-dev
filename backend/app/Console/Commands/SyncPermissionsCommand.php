<?php

namespace App\Console\Commands;

use App\Models\Permission;
use App\Support\Permissions;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

class SyncPermissionsCommand extends Command
{
    protected $signature = 'permissions:sync
                            {--prune : Delete permissions in the database that are not in App\Support\Permissions}';

    protected $description = 'Make the permissions table match App\Support\Permissions and give the super-admin role every permission';

    public function handle(): int
    {
        $result = Permissions::sync();

        // Older versions cached permissions without an expiry; make sure no stale copy lingers.
        Cache::forget('app.permissions');

        $this->info(sprintf(
            'Permissions in sync: %d defined, %d created, %d updated.',
            count(Permissions::names()),
            count($result['created']),
            $result['updated'],
        ));

        foreach ($result['created'] as $name) {
            $this->line("  + {$name}");
        }

        if ($result['unknown'] !== []) {
            if ($this->option('prune')) {
                Permission::query()->whereIn('name', $result['unknown'])->get()->each->delete();
                $this->warn('Removed unknown permissions: '.implode(', ', $result['unknown']));
            } else {
                $this->warn('Not in the permission list (use --prune to remove): '.implode(', ', $result['unknown']));
            }
        }

        return self::SUCCESS;
    }
}
