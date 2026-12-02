<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class ResetStaffPasswordsCommand extends Command
{
    protected $signature = 'staff:reset-passwords
                            {--dry-run : Show how many staff would be updated without changing anything}
                            {--chunk=500 : Number of records to load and update per batch}
                            {--rounds=8 : Bcrypt cost (12 is slow ~225ms/hash; 8 is ~14ms/hash)}
                            {--force : Skip confirmation prompt}';

    protected $description = 'Set every staff password to their service number (hashed)';

    public function handle(): int
    {
        $total = DB::table('staff')->whereNotNull('service_no')->where('service_no', '!=', '')->count();

        $this->info("Staff with a service number: {$total}");

        if ($this->option('dry-run')) {
            $this->warn('DRY RUN - no passwords changed.');

            return self::SUCCESS;
        }

        if (! $this->option('force') && ! $this->confirm("Reset the password of {$total} staff to their service number?", false)) {
            $this->warn('Cancelled.');

            return self::SUCCESS;
        }

        $rounds = max(4, min(12, (int) $this->option('rounds')));
        $this->info("Bcrypt cost: {$rounds}");

        $bar = $this->output->createProgressBar($total);
        $bar->start();
        $updated = 0;

        DB::table('staff')
            ->whereNotNull('service_no')
            ->where('service_no', '!=', '')
            ->select('id', 'service_no')
            ->orderBy('id')
            ->chunkById((int) $this->option('chunk'), function ($rows) use (&$updated, $bar, $rounds) {
                // One UPDATE per batch (CASE) instead of one per row: far fewer
                // round trips to a remote database.
                $cases = '';
                $bindings = [];
                $ids = [];
                foreach ($rows as $row) {
                    $cases .= ' WHEN ? THEN ?';
                    $bindings[] = $row->id;
                    $bindings[] = Hash::driver('bcrypt')->make(trim($row->service_no), ['rounds' => $rounds]);
                    $ids[] = $row->id;
                    $bar->advance();
                }
                $in = implode(',', array_fill(0, count($ids), '?'));
                DB::update(
                    "UPDATE staff SET password = CASE id{$cases} END WHERE id IN ({$in})",
                    array_merge($bindings, $ids)
                );
                $updated += count($ids);
            });

        $bar->finish();
        $this->newLine(2);
        $this->info("Updated {$updated} staff passwords.");

        return self::SUCCESS;
    }
}
