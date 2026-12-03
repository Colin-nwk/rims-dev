<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class SeedLoadTestStaffCommand extends Command
{
    /**
     * Service numbers of load-test staff start with this, so they are easy to find and remove.
     */
    public const SERVICE_NO_PREFIX = 'LOADTEST';

    protected $signature = 'loadtest:seed-staff
                            {count=1000 : Number of test staff to create}
                            {--password=LoadTest#2026 : Password every test staff member gets}
                            {--csv=loadtest-staff.csv : CSV of service_no,password written under storage/app}
                            {--delete : Remove all load-test staff (and their tokens) instead}
                            {--force : Allow running when APP_ENV=production}';

    protected $description = 'Create (or remove) staff accounts for load testing on a staging copy';

    public function handle(): int
    {
        if (app()->isProduction() && ! $this->option('force')) {
            $this->error('Refusing to run in production. Load test a staging copy; pass --force only if you are sure.');

            return self::FAILURE;
        }

        if ($this->option('delete')) {
            return $this->deleteLoadTestStaff();
        }

        $count = max(1, (int) $this->argument('count'));
        $password = (string) $this->option('password');
        $passwordHash = Hash::make($password);
        $now = now();

        $existing = DB::table('staff')->where('service_no', 'like', self::SERVICE_NO_PREFIX.'%')->count();
        $bar = $this->output->createProgressBar($count);
        $serviceNumbers = [];

        foreach (array_chunk(range($existing + 1, $existing + $count), 500) as $chunk) {
            $rows = [];
            foreach ($chunk as $number) {
                $serviceNo = self::SERVICE_NO_PREFIX.str_pad((string) $number, 6, '0', STR_PAD_LEFT);
                $serviceNumbers[] = $serviceNo;
                $rows[] = [
                    'service_no' => $serviceNo,
                    'file_no' => 'LT-'.$number,
                    'ippis' => 'LT'.$number,
                    'surname' => 'Loadtest',
                    'first_name' => 'Staff '.$number,
                    'password' => $passwordHash,
                    'status' => 1,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }

            DB::table('staff')->insert($rows);
            $bar->advance(count($rows));
        }

        $bar->finish();
        $this->newLine();

        $csvPath = storage_path('app/'.basename((string) $this->option('csv')));
        $handle = fopen($csvPath, 'w');
        fputcsv($handle, ['service_no', 'password']);
        foreach ($serviceNumbers as $serviceNo) {
            fputcsv($handle, [$serviceNo, $password]);
        }
        fclose($handle);

        $this->info("Created {$count} load-test staff. Credentials: {$csvPath}");

        return self::SUCCESS;
    }

    private function deleteLoadTestStaff(): int
    {
        $staffIds = DB::table('staff')->where('service_no', 'like', self::SERVICE_NO_PREFIX.'%')->pluck('id');

        foreach ($staffIds->chunk(1000) as $chunk) {
            DB::table('personal_access_tokens')
                ->where('tokenable_type', \App\Models\Staff::class)
                ->whereIn('tokenable_id', $chunk)
                ->delete();
            DB::table('staff')->whereIn('id', $chunk)->delete();
        }

        $this->info("Removed {$staffIds->count()} load-test staff.");

        return self::SUCCESS;
    }
}
