<?php

namespace Database\Seeders;

use App\Support\Permissions;
use Illuminate\Database\Seeder;

class PermissionSeeder extends Seeder
{
    /**
     * Run the database seeds. The permission list lives in App\Support\Permissions.
     */
    public function run(): void
    {
        Permissions::sync();
    }
}
