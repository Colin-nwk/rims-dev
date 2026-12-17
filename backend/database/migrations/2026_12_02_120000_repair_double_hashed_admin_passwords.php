<?php

use App\Models\ChangeRequest;
use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Admin password changes were hashed twice when their change request was approved, so the
 * password the admin typed could never log in. The approved change request still holds the
 * correct single hash: when the user's current hash is exactly a hash of that stored hash,
 * the stored hash is restored. Users whose password was changed again since are left alone.
 */
return new class extends Migration
{
    public function up(): void
    {
        ChangeRequest::query()
            ->where('model_type', User::class)
            ->where('type', 'UPDATE')
            ->where('status', 'APPROVED')
            ->whereNotNull('model_id')
            ->orderByDesc('id')
            ->get()
            ->unique('model_id')
            ->each(function (ChangeRequest $request): void {
                $storedHash = $request->data['password'] ?? null;
                if (! is_string($storedHash) || ! Hash::isHashed($storedHash)) {
                    return;
                }

                $current = DB::table('users')->where('id', $request->model_id)->value('password');

                if ($current && $current !== $storedHash && Hash::check($storedHash, $current)) {
                    DB::table('users')->where('id', $request->model_id)->update(['password' => $storedHash]);
                }
            });
    }

    public function down(): void
    {
        // Data repair; not reversible.
    }
};
