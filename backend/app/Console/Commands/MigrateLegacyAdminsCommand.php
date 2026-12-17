<?php

namespace App\Console\Commands;

use App\Models\Role;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Copies the old RIMS `admin` logins into the new `users` table.
 *
 * Old bcrypt password hashes are kept, so admins sign in with the password they already use.
 * Accounts whose old password is not bcrypt (the new app cannot check it) get a random
 * temporary password, printed once. Emails already present in `users` are left alone,
 * so the command can be run again.
 */
class MigrateLegacyAdminsCommand extends Command
{
    protected $signature = 'rims:migrate-legacy-admins
                            {--role=super-admin : Role slug given to every migrated admin}
                            {--dry-run : Show what would happen without writing anything}';

    protected $description = 'Copy admin logins from the old RIMS database into users';

    public function handle(): int
    {
        $role = Role::where('slug', $this->option('role'))->first();

        if ($role === null) {
            $this->error("Role \"{$this->option('role')}\" not found. Run the RoleSeeder first.");

            return self::FAILURE;
        }

        $dryRun = (bool) $this->option('dry-run');
        $admins = DB::connection('rims_old')->table('admin')->orderBy('id')->get();
        $rows = [];
        $temporary = [];

        foreach ($admins as $admin) {
            $email = Str::lower(trim((string) $admin->email));
            $name = trim(preg_replace('/\s+/', ' ', "{$admin->first_name} {$admin->last_name}")) ?: $email;
            $hash = $this->bcryptHash((string) $admin->password);
            $active = $this->isActive($admin->activated) && $this->isActive($admin->status);

            $row = [
                $admin->id, $email ?: '(none)', $admin->account_type, $admin->activated, $admin->status,
                $hash ? 'bcrypt (kept)' : 'other (temporary)',
            ];

            if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $rows[] = [...$row, 'skipped: no valid email'];

                continue;
            }

            if (User::where('email', $email)->exists()) {
                $rows[] = [...$row, 'skipped: email already a user'];

                continue;
            }

            $rows[] = [...$row, ($dryRun ? 'would create' : 'created').($active ? '' : ' (inactive)')];

            if ($dryRun) {
                continue;
            }

            if ($hash === null) {
                $plain = Str::password(16, symbols: false);
                $hash = Hash::make($plain);
                $temporary[] = [$email, $plain];
            }

            // Insert directly: the model's "hashed" cast would hash the stored hash again.
            $id = DB::table('users')->insertGetId([
                'name' => $name,
                'email' => $email,
                'password' => $hash,
                'status' => $active ? User::STATUS_ACTIVE : User::STATUS_INACTIVE,
                'email_verified_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            User::findOrFail($id)->roles()->syncWithoutDetaching([$role->id]);
        }

        $this->table(['old id', 'email', 'account_type', 'activated', 'status', 'password', 'result'], $rows);

        if ($temporary !== []) {
            $this->warn('Temporary passwords (shown once; give each to its owner and ask them to change it):');
            $this->table(['email', 'temporary password'], $temporary);
        }

        return self::SUCCESS;
    }

    /** The stored hash if it is bcrypt, in the $2y$ form Laravel checks; otherwise null. */
    protected function bcryptHash(string $stored): ?string
    {
        if (! preg_match('/^\$2[abxy]\$\d{2}\$[.\/A-Za-z0-9]{53}$/', $stored)) {
            return null;
        }

        return '$2y$'.substr($stored, 4);
    }

    protected function isActive(mixed $value): bool
    {
        return in_array(Str::lower(trim((string) $value)), ['1', 'active', 'yes', 'true', 'activated'], true);
    }
}
