<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Trusted Proxies
    |--------------------------------------------------------------------------
    |
    | The API runs behind a hosting proxy (Render). Unless that proxy is trusted,
    | every request appears to come from the proxy's address, so all users share
    | one IP-based rate limit. Read by Illuminate\Http\Middleware\TrustProxies.
    |
    | "*"  trusts the machine that connects to the app (the hosting proxy) and
    |      reads the client address it forwards in X-Forwarded-For.
    | A comma separated list of IPs/CIDR ranges trusts only those proxies, which
    | is needed when several proxies (for example a CDN and a load balancer)
    | sit in front of the app.
    | Leave empty only when the app is reached directly, with no proxy at all.
    |
    */
    'proxies' => env('TRUSTED_PROXIES', '*') ?: null,
];
