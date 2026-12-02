<?php

namespace Tests\Feature;

use App\Support\Permissions;
use Database\Seeders\PermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

/**
 * A permission name that is checked in code but missing from App\Support\Permissions can never
 * be granted, so every check of it ends in a 403. These tests catch such typos and omissions.
 */
class PermissionNamesConsistencyTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return list<string>
     */
    private function backendAbilities(): array
    {
        $abilities = [];
        $pattern = '/(?:authorize|can|cannot|allows|denies|check|any|none)\(\s*\[?\s*[\'"]([a-z_-]+\.[a-z_]+)[\'"]|[\'"]can:([a-z_-]+\.[a-z_]+)[\'"]|middleware\(\s*[\'"]can:([a-z_-]+\.[a-z_]+)/';

        foreach (['app', 'routes'] as $directory) {
            foreach (File::allFiles(base_path($directory)) as $file) {
                if ($file->getExtension() !== 'php') {
                    continue;
                }
                if (preg_match_all($pattern, $file->getContents(), $matches)) {
                    foreach ([1, 2, 3] as $group) {
                        $abilities = [...$abilities, ...array_filter($matches[$group])];
                    }
                }
            }
        }

        return array_values(array_unique($abilities));
    }

    /**
     * @return array<string, list<string>>
     */
    private function frontendPermissions(): array
    {
        $root = base_path('../frontend-new/src');
        if (! is_dir($root)) {
            $this->markTestSkipped('Frontend sources are not available.');
        }

        $found = [];
        foreach (File::allFiles($root) as $file) {
            if (! in_array($file->getExtension(), ['ts', 'tsx'], true)) {
                continue;
            }

            $contents = $file->getContents();
            $names = [];

            if ($file->getFilename() === 'permissions.ts') {
                preg_match_all('/"([a-z_-]+\.[a-z_]+)"/', $contents, $matches);
                $names = $matches[1];
            } elseif (preg_match_all('/has(?:Any|All)?Permissions?\(\s*(\[[^\]]*\]|"[^"]*")/', $contents, $calls)) {
                foreach ($calls[1] as $argument) {
                    preg_match_all('/"([^"]+)"/', $argument, $matches);
                    $names = [...$names, ...$matches[1]];
                }
            }

            if ($names !== []) {
                $found[$file->getRelativePathname()] = array_values(array_unique($names));
            }
        }

        return $found;
    }

    public function test_every_permission_checked_in_the_backend_is_defined(): void
    {
        $abilities = $this->backendAbilities();

        $this->assertNotEmpty($abilities, 'No permission checks were found; the scan pattern needs updating.');
        $this->assertSame([], array_values(array_diff($abilities, Permissions::names())), 'Permissions checked in code but missing from App\Support\Permissions.');
    }

    public function test_every_permission_used_by_the_frontend_is_defined(): void
    {
        $frontend = $this->frontendPermissions();

        $this->assertNotEmpty($frontend, 'No frontend permission checks were found; the scan pattern needs updating.');

        foreach ($frontend as $file => $names) {
            $this->assertSame([], array_values(array_diff($names, Permissions::names())), "Unknown permission used in frontend file {$file}.");
        }
    }

    public function test_the_frontend_permission_constants_match_the_backend_list(): void
    {
        $file = base_path('../frontend-new/src/lib/permissions.ts');
        if (! is_file($file)) {
            $this->markTestSkipped('Frontend sources are not available.');
        }

        preg_match_all('/:\s*"([a-z_-]+\.[a-z_]+)"/', file_get_contents($file), $matches);

        $this->assertEqualsCanonicalizing(Permissions::names(), $matches[1], 'frontend-new/src/lib/permissions.ts is out of sync with App\Support\Permissions.');
    }

    public function test_sync_on_an_empty_database_creates_everything_and_is_idempotent(): void
    {
        \App\Models\Role::query()->firstOrCreate(['slug' => 'super-admin'], ['name' => 'Super Admin']);

        $this->assertNotEmpty(Permissions::drift());

        $first = Permissions::sync();
        $this->assertCount(count(Permissions::names()), $first['created']);
        $this->assertSame([], Permissions::drift());

        $second = Permissions::sync();
        $this->assertSame([], $second['created']);
        $this->assertSame(0, $second['updated']);
        $this->assertSame([], $second['unknown']);
    }

    public function test_drift_reports_a_missing_permission_and_a_super_admin_without_it(): void
    {
        \App\Models\Role::query()->firstOrCreate(['slug' => 'super-admin'], ['name' => 'Super Admin']);
        Permissions::sync();

        \App\Models\Permission::query()->where('name', 'report.view')->delete();
        $this->assertSame(['report.view'], Permissions::drift());

        Permissions::sync();
        $role = \App\Models\Role::query()->where('slug', 'super-admin')->first();
        $role->permissions()->detach(\App\Models\Permission::query()->where('name', 'staff.view')->value('id'));
        $this->assertSame(['staff.view'], Permissions::drift());
    }

    public function test_permission_names_are_unique_and_well_formed(): void
    {
        $names = Permissions::names();

        $this->assertSame($names, array_values(array_unique($names)));
        foreach ($names as $name) {
            $this->assertMatchesRegularExpression('/^[a-z_-]+\.[a-z_]+$/', $name);
        }
    }

    public function test_the_seeder_creates_exactly_the_defined_permissions(): void
    {
        $this->seed(PermissionSeeder::class);

        $this->assertEqualsCanonicalizing(
            Permissions::names(),
            \App\Models\Permission::query()->pluck('name')->all(),
        );
    }
}
