<?php

return [
    /*
    |--------------------------------------------------------------------------
    | SSRF Protection Whitelist
    |--------------------------------------------------------------------------
    |
    | This whitelist contains a list of domains or IPs that are allowed to be
    | accessed even if they resolve to private/local IP addresses.
    | Set this in your .env via SSRF_WHITELIST (comma separated).
    |
    */
    'ssrf_whitelist' => array_filter(explode(',', env('SSRF_WHITELIST', ''))),

    /*
    |--------------------------------------------------------------------------
    | Rate Limits (requests per minute)
    |--------------------------------------------------------------------------
    |
    | auth_per_account: login/reset attempts for one account from one IP.
    | auth_per_ip:      all login/reset attempts from one IP, whatever the account.
    |                   Many people on one office or venue network share one IP,
    |                   so this ceiling is deliberately generous.
    | api_per_account:  requests from one signed-in account. Some pages (the
    |                   statistics page) load more than 20 endpoints at once.
    | sensitive_per_account: password changes/resets, exports and bulk uploads.
    |
    */
    'rate_limits' => [
        'auth_per_account' => (int) env('RATE_LIMIT_AUTH_PER_ACCOUNT', 10),
        'auth_per_ip' => (int) env('RATE_LIMIT_AUTH_PER_IP', 500),
        'api_per_account' => (int) env('RATE_LIMIT_API_PER_ACCOUNT', 300),
        'sensitive_per_account' => (int) env('RATE_LIMIT_SENSITIVE_PER_ACCOUNT', 30),
    ],
];
