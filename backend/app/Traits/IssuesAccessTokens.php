<?php

namespace App\Traits;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\NewAccessToken;

/**
 * Shared login steps for staff and admin accounts, written to keep each login to the fewest
 * database writes and to never leave a PHP worker sleeping.
 */
trait IssuesAccessTokens
{
    /**
     * A hash to check against when no account matches, made once per PHP worker.
     */
    private static ?string $dummyPasswordHash = null;

    /**
     * Checks the password in constant work: an unknown account still costs one hash check,
     * so response times do not reveal which service numbers or emails exist.
     */
    protected function passwordMatches(?Model $account, string $password): bool
    {
        $storedHash = $account?->getAuthPassword();

        if (! is_string($storedHash) || $storedHash === '') {
            Hash::check($password, self::$dummyPasswordHash ??= Hash::make('rims-dummy-password'));

            return false;
        }

        // Passwords carried over from the old RIMS are unsalted MD5 or SHA-256 hex digests.
        // They are accepted once more and re-hashed with bcrypt by recordSuccessfulLogin().
        if (preg_match('/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/i', $storedHash)) {
            Hash::check($password, self::$dummyPasswordHash ??= Hash::make('rims-dummy-password'));
            $digest = hash(strlen($storedHash) === 32 ? 'md5' : 'sha256', $password);

            return hash_equals(strtolower($storedHash), $digest);
        }

        return Hash::check($password, $storedHash);
    }

    /**
     * Stamps the login time and, in the same write, re-hashes the password when the hashing
     * cost has changed (for example after lowering BCRYPT_ROUNDS).
     */
    protected function recordSuccessfulLogin(Model $account, string $password): void
    {
        $changes = ['last_login' => now()];

        if (Hash::needsRehash($account->getAuthPassword())) {
            $changes['password'] = $password;
        }

        $account->update($changes);
    }

    /**
     * Creates the Sanctum token with the client IP already set: one insert instead of an
     * insert followed by an update.
     */
    protected function issueAccessToken(Model $account, Request $request): NewAccessToken
    {
        $plainTextToken = $account->generateTokenString();

        $token = $account->tokens()->make([
            'name' => $request->userAgent() ?? 'Unknown Device',
            'token' => hash('sha256', $plainTextToken),
            'abilities' => ['*'],
        ]);
        $token->forceFill(['ip_address' => $request->ip()])->save();

        return new NewAccessToken($token, $token->getKey().'|'.$plainTextToken);
    }
}
