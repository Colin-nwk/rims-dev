#!/bin/bash
set -o errexit

# Size the PHP-FPM pool from the memory this container is allowed to use.
# Override any value by setting it as an environment variable (e.g. on Render).
container_memory_mb() {
    local bytes=""
    if [ -r /sys/fs/cgroup/memory.max ]; then
        bytes=$(cat /sys/fs/cgroup/memory.max)
    elif [ -r /sys/fs/cgroup/memory/memory.limit_in_bytes ]; then
        bytes=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes)
    fi

    # "max" or a huge number means no limit: fall back to the machine's total memory.
    if [ -z "$bytes" ] || [ "$bytes" = "max" ] || [ "$bytes" -gt 1099511627776 ]; then
        bytes=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) * 1024 ))
    fi

    echo $(( bytes / 1024 / 1024 ))
}

if [ -z "$PHP_FPM_MAX_CHILDREN" ]; then
    memory_mb=$(container_memory_mb)
    reserved_mb=${PHP_FPM_RESERVED_MB:-150}   # nginx, the queue worker and the OS
    per_worker_mb=${PHP_FPM_WORKER_MB:-60}    # typical Laravel request footprint
    PHP_FPM_MAX_CHILDREN=$(( (memory_mb - reserved_mb) / per_worker_mb ))
    [ "$PHP_FPM_MAX_CHILDREN" -lt 4 ] && PHP_FPM_MAX_CHILDREN=4
    [ "$PHP_FPM_MAX_CHILDREN" -gt 64 ] && PHP_FPM_MAX_CHILDREN=64
    echo "Container memory ${memory_mb}MB -> PHP-FPM max_children ${PHP_FPM_MAX_CHILDREN}"
fi

export PHP_FPM_MAX_CHILDREN
export PHP_FPM_MIN_SPARE_SERVERS=${PHP_FPM_MIN_SPARE_SERVERS:-$(( PHP_FPM_MAX_CHILDREN / 4 > 1 ? PHP_FPM_MAX_CHILDREN / 4 : 1 ))}
export PHP_FPM_MAX_SPARE_SERVERS=${PHP_FPM_MAX_SPARE_SERVERS:-$(( PHP_FPM_MAX_CHILDREN / 2 > 2 ? PHP_FPM_MAX_CHILDREN / 2 : 2 ))}
export PHP_FPM_START_SERVERS=${PHP_FPM_START_SERVERS:-$PHP_FPM_MIN_SPARE_SERVERS}

echo "Clearing configuration cache..."
php artisan config:clear
php artisan route:clear
php artisan view:clear

echo "Running database migrations..."
php artisan migrate --force --no-interaction

echo "Syncing permissions..."
php artisan permissions:sync

echo "Clearing cache after migrations..."
php artisan cache:clear

echo "Optimizing application..."
php artisan config:cache
php artisan route:cache
php artisan view:cache

echo "Setting storage permissions..."
# Artisan above runs as root, so files it wrote (compiled views, today's log) belong to root.
# PHP-FPM runs as www-data and gets "Permission denied" (a 500) when it needs to rewrite one.
# Only files with the wrong owner are touched, so this stays quick on a large storage folder.
find storage bootstrap/cache ! -user www-data -exec chown www-data:www-data {} +
chmod -R ug+rwX storage bootstrap/cache

# Started only now: OPcache skips timestamp checks, so PHP-FPM must not load
# any file before the caches above are written.
echo "Starting PHP-FPM..."
php-fpm -D

# Set RUN_QUEUE_WORKER=false when a separate worker service runs `php artisan queue:work`.
if [ "${RUN_QUEUE_WORKER:-true}" != "false" ]; then
    echo "Starting queue worker in background..."
    # As www-data, so the files it writes (logs, cache) stay writable by PHP-FPM.
    su -s /bin/sh -c "php artisan queue:work --sleep=3 --tries=3 --max-time=3600" www-data &
fi

echo "Starting Nginx..."
# Start Nginx in the foreground
nginx -g "daemon off;"
