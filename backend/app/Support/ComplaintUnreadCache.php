<?php

namespace App\Support;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Support\Facades\Cache;

/**
 * Short cache for the Help Desk unread badge, which every signed-in page asks for.
 *
 * Any write to a ticket, message or read marker bumps a version number, so a cached count is
 * never older than the last change; between changes, repeated polls are answered from cache.
 */
class ComplaintUnreadCache
{
    private const VERSION_KEY = 'complaints:unread-version';

    private const TTL_SECONDS = 60;

    public static function remember(Authenticatable $user, Closure $count): int
    {
        $version = (int) Cache::get(self::VERSION_KEY, 0);
        $key = sprintf('complaints:unread:%d:%s:%s', $version, class_basename($user), $user->getAuthIdentifier());

        return (int) Cache::remember($key, self::TTL_SECONDS, $count);
    }

    public static function bump(): void
    {
        Cache::add(self::VERSION_KEY, 0);
        Cache::increment(self::VERSION_KEY);
    }
}
