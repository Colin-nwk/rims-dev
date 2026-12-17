<?php

namespace App\Providers;

use Closure;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Scoped: remembered for one request only, so queue workers never reuse stale results.
        $this->app->scoped(\App\Services\PermissionResolver::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        try {
            // Register global 'safe_url' validation rule
            \Illuminate\Support\Facades\Validator::extend('safe_url', function ($attribute, $value, $parameters, $validator) {
                $rule = new \App\Rules\SafeUrl;
                $passes = true;
                $fail = function ($message) use (&$passes) {
                    $passes = false;
                };

                $rule->validate($attribute, $value, $fail);

                return $passes;
            }, 'The :attribute must be a safe URL (publicly accessible).');

            $this->configureRateLimiting();

            // One authorization check for every permission: roles and their permissions are read
            // from the database (never from a long-lived cache), so role changes apply at once.
            \Illuminate\Support\Facades\Gate::before(function ($user, $ability, $arguments = []) {
                return app(\App\Services\PermissionResolver::class)->authorize(
                    $user instanceof \Illuminate\Database\Eloquent\Model ? $user : null,
                    (string) $ability,
                    $arguments[0] ?? null,
                );
            });

            $this->syncPermissionsAfterMigrate();
            $this->warnAboutPermissionDrift();
        } catch (\Exception $e) {
            // Ignore failures while the application is still being installed
        }
    }

    /**
     * Rate limits are kept per account wherever possible. Limits keyed only by IP put everyone
     * behind one proxy or one office network into a single shared bucket.
     */
    private function configureRateLimiting(): void
    {
        // Signed-in API traffic: one bucket per account.
        RateLimiter::for('api', function (Request $request): Limit {
            return Limit::perMinute((int) config('security.rate_limits.api_per_account', 300))
                ->by('account:'.self::accountKey($request))
                ->response(self::tooManyRequestsResponse('api', 'Too many requests. Please try again later.'));
        });

        // Login, password set/reset and public complaint forms: a strict limit per account
        // (identified by service number or email) and a generous ceiling per IP.
        RateLimiter::for('auth', function (Request $request): array {
            $identifier = self::credentialIdentifier($request);
            $message = 'Too many authentication attempts. Please try again later.';

            $byIp = Limit::perMinute((int) config('security.rate_limits.auth_per_ip', 500))
                ->by('ip:'.$request->ip())
                ->response(self::tooManyRequestsResponse('auth', $message));

            if ($identifier === null) {
                return [$byIp];
            }

            return [
                Limit::perMinute((int) config('security.rate_limits.auth_per_account', 10))
                    ->by('account:'.$identifier.'|'.$request->ip())
                    ->response(self::tooManyRequestsResponse('auth', $message)),
                $byIp,
            ];
        });

        // Password changes/resets, exports and bulk uploads: a tighter limit per account.
        RateLimiter::for('sensitive', function (Request $request): Limit {
            return Limit::perMinute((int) config('security.rate_limits.sensitive_per_account', 30))
                ->by('account:'.self::accountKey($request))
                ->response(self::tooManyRequestsResponse('sensitive', 'Too many requests to this action. Please try again later.'));
        });
    }

    /**
     * Staff and admin users live in different tables and can share an id, so the model type is
     * part of the key. Unauthenticated requests fall back to the client IP.
     */
    private static function accountKey(Request $request): string
    {
        $user = $request->user();

        if ($user instanceof Model) {
            return $user->getMorphClass().':'.$user->getKey();
        }

        return 'ip:'.$request->ip();
    }

    /**
     * The account a login or reset attempt is for, normalised so "ABC1" and " abc1 " match.
     */
    private static function credentialIdentifier(Request $request): ?string
    {
        foreach (['service_no', 'email'] as $field) {
            $value = $request->input($field);

            if (is_string($value) && trim($value) !== '') {
                return $field.':'.mb_strtolower(trim($value));
            }
        }

        return null;
    }

    /**
     * Builds the 429 response, keeping Laravel's Retry-After and X-RateLimit headers so clients
     * know how long to wait, and logs the addresses involved to help diagnose proxy setups.
     */
    private static function tooManyRequestsResponse(string $limiter, string $message): Closure
    {
        return function (Request $request, array $headers) use ($limiter, $message): JsonResponse {
            Log::warning('Rate limit reached', [
                'limiter' => $limiter,
                'path' => $request->path(),
                'ip' => $request->ip(),
                'remote_addr' => $request->server('REMOTE_ADDR'),
                'x_forwarded_for' => $request->header('X-Forwarded-For'),
                'cf_connecting_ip' => $request->header('CF-Connecting-IP'),
                'true_client_ip' => $request->header('True-Client-IP'),
            ]);

            return response()->json([
                'status' => 'Error',
                'message' => $message,
                'retry_after' => isset($headers['Retry-After']) ? (int) $headers['Retry-After'] : null,
            ], 429, $headers);
        };
    }

    /**
     * Keep the permissions table in step with App\Support\Permissions on every deploy that runs
     * `php artisan migrate`, whatever script or platform does it (not only docker/start.sh).
     */
    private function syncPermissionsAfterMigrate(): void
    {
        if ($this->app->runningUnitTests()) {
            return;
        }

        \Illuminate\Support\Facades\Event::listen(\Illuminate\Console\Events\CommandFinished::class, function ($event) {
            if ($event->command === 'migrate' && $event->exitCode === 0 && ! $event->input->hasParameterOption('--pretend')) {
                try {
                    \App\Support\Permissions::sync();
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::error('permissions:sync after migrate failed: '.$e->getMessage());
                }
            }
        });
    }

    /**
     * If a deploy skipped the sync, say so in the log (at most once an hour) instead of leaving
     * people to discover it as unexplained 403 errors.
     */
    private function warnAboutPermissionDrift(): void
    {
        if ($this->app->runningInConsole() || $this->app->runningUnitTests()) {
            return;
        }

        if (! \Illuminate\Support\Facades\Cache::add('permissions.drift-checked', true, 3600)) {
            return;
        }

        $drift = \App\Support\Permissions::drift();
        if ($drift !== []) {
            \Illuminate\Support\Facades\Log::error('Permissions are out of sync with the code. Run `php artisan permissions:sync`. Missing: '.implode(', ', $drift));
        }
    }
}
