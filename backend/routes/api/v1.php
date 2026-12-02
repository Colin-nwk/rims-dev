<?php

use App\Http\Controllers\V1\AuthController;
use App\Http\Controllers\V1\ChangeRequestController;
use App\Http\Controllers\V1\ComplaintController;
use App\Http\Controllers\V1\DashboardController;
use App\Http\Controllers\V1\FileController;
use App\Http\Controllers\V1\GenericController;
use App\Http\Controllers\V1\PermissionController;
use App\Http\Controllers\V1\RoleController;
use App\Http\Controllers\V1\StaffAuthController;
use App\Http\Controllers\V1\StaffCareerController;
use App\Http\Controllers\V1\StaffController;
use App\Http\Controllers\V1\StaffDocumentController;
use App\Http\Controllers\V1\StaffEducationController;
use App\Http\Controllers\V1\StaffPostingController;
use App\Http\Controllers\V1\StaffReportController;
use App\Http\Controllers\V1\StatisticsController;
use App\Http\Controllers\V1\UserAuthController;
use App\Http\Controllers\V1\UserController;
use App\Http\Middleware\EnsureAuthenticatedAccountIsActive;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API V1 Routes
|--------------------------------------------------------------------------
*/

// ==============================================================================
// PUBLIC ROUTES
// ==============================================================================

// Staff Authentication & Registration
Route::prefix('staff')->group(function () {
    Route::post('login', [StaffAuthController::class, 'login'])->middleware('throttle:auth');
    Route::post('state/login', [StaffAuthController::class, 'stateLogin'])->middleware('throttle:auth');
    Route::post('confirm', [StaffAuthController::class, 'confirmServiceNumber'])->middleware('throttle:auth');
    Route::post('set-password', [StaffAuthController::class, 'setPassword'])->middleware('throttle:auth');
    Route::post('forgot-password', [StaffAuthController::class, 'forgotPassword'])->middleware('throttle:auth');
    Route::post('reset-password', [StaffAuthController::class, 'resetPassword'])->middleware('throttle:auth');
});

// User Authentication
Route::prefix('user')->group(function () {
    Route::post('login', [UserAuthController::class, 'login'])->middleware('throttle:auth');
    Route::post('forgot-password', [UserAuthController::class, 'forgotPassword'])->middleware('throttle:auth');
    Route::post('reset-password', [UserAuthController::class, 'resetPassword'])->middleware('throttle:auth');
});

// Generic Read-Only Resources (Zones, States, Prisons, Degree Types, Rankings, Levels, Marital Statuses)
Route::get('{model}', [GenericController::class, 'index'])->where('model', 'zones|states|prisons|degree_types|rankings|levels|marital_statuses|statuses|work_distributions|training_institutes|directorates');
Route::get('{model}/{id}', [GenericController::class, 'show'])->where('model', 'zones|states|prisons|degree_types|rankings|levels|marital_statuses|statuses|work_distributions|training_institutes|directorates');

Route::get('generic-data', [GenericController::class, 'getGenericData'])->middleware('cache.headers:private;max_age=600;etag');

// Staff ID Card - Public access (for QR code scanning)
Route::get('staff/id-card/{serviceNo}', [StaffController::class, 'idCard'])->middleware('throttle:60,1');

// Staff Photo - Public access (serves photos with CORS headers for ID card generation)
Route::get('staff/photo/{path}', [StaffController::class, 'servePhoto'])->where('path', '.*');

// Uploaded files (documents, certificates). Private files need a signed link from
// GET file-links (below); the link works without the API token for a few minutes.
Route::get('files/{path}', [FileController::class, 'show'])->where('path', '.*')->name('files.show');

// Public Complaint Submission (validates staff via service_no + ippis)
Route::post('complaints/public', [ComplaintController::class, 'storePublic'])->middleware('throttle:auth');

// ==============================================================================
// PROTECTED ROUTES (Sanctum Auth)
// ==============================================================================

// throttle:api is one bucket per signed-in account, so users never share a limit with each other.
Route::middleware(['auth:sanctum', EnsureAuthenticatedAccountIsActive::class, 'throttle:api'])->group(function () {

    // --- Authentication & Profile ---
    Route::post('logout', [AuthController::class, 'logout']);

    // User Context
    Route::get('/user', function (Request $request) {
        return $request->user();
    });

    // Legacy Staff Profile Endpoint (kept for compatibility)
    Route::prefix('staff')->group(function () {
        Route::get('user', fn (Request $request) => $request->user());
        Route::post('change-password', [StaffAuthController::class, 'changePassword'])->middleware('throttle:sensitive');
    });

    // Current account + fresh roles/permissions (works for admin users and staff)
    Route::get('auth/session', [AuthController::class, 'session']);

    // Short-lived signed link for a private uploaded file the user may see
    Route::get('file-links', [FileController::class, 'sign']);

    // User Profile Endpoint
    Route::prefix('user')->group(function () {
        Route::get('me', fn (Request $request) => $request->user());
        Route::post('change-password', [UserAuthController::class, 'changePassword'])->middleware('throttle:sensitive');
    });

    // --- Dashboard ---
    Route::get('dashboard', [DashboardController::class, 'index']);

    // --- Statistics ---
    // Statistics are aggregates of staff data, so they need the same view access as the staff list.
    Route::prefix('statistics')->middleware('can:staff.view')->group(function () {
        Route::get('/', [StatisticsController::class, 'index']);
        Route::get('gender', [StatisticsController::class, 'gender']);
        Route::get('marital-status', [StatisticsController::class, 'maritalStatus']);
        Route::get('state-of-origin', [StatisticsController::class, 'stateOfOrigin']);
        Route::get('posting-category', [StatisticsController::class, 'postingCategory']);
        Route::get('posting-state', [StatisticsController::class, 'postingState']);
        Route::get('assigned-state', [StatisticsController::class, 'postingState']);
        Route::get('zone', [StatisticsController::class, 'zone']);
        Route::get('rank', [StatisticsController::class, 'rank']);
        Route::get('initial-rank', [StatisticsController::class, 'initialRank']);
        Route::get('level', [StatisticsController::class, 'level']);
        Route::get('department', [StatisticsController::class, 'department']);
        Route::get('staff-status', [StatisticsController::class, 'staffStatus']);
        Route::get('education-type', [StatisticsController::class, 'educationType']);
        Route::get('appointment-trends', [StatisticsController::class, 'appointmentTrends']);
        Route::get('age-groups', [StatisticsController::class, 'ageGroups']);
        Route::get('prison', [StatisticsController::class, 'prison']);
        Route::get('lga', [StatisticsController::class, 'lga']);
        Route::get('documents/verification', [StatisticsController::class, 'documentVerification']);
        Route::get('documents/expiry', [StatisticsController::class, 'documentExpiry']);
        Route::get('retirement-eligibility', [StatisticsController::class, 'retirementEligibility']);
        Route::get('promotion-eligibility', [StatisticsController::class, 'promotionEligibility']);
    });

    // --- Staff Management ---
    Route::get('staff-report-options', [StaffReportController::class, 'options']);
    Route::post('staff-reports/query', [StaffReportController::class, 'query']);
    Route::post('staff-reports/export', [StaffReportController::class, 'export'])->middleware('throttle:sensitive');
    Route::get('staff-reports/{staff}', [StaffReportController::class, 'show']);
    Route::get('staff/export', [StaffController::class, 'export'])->middleware('throttle:sensitive');
    Route::get('staff/{staff}/id-card', [StaffController::class, 'printableIdCard']);
    Route::apiResource('staff', StaffController::class);
    // Staff Role Management
    Route::post('staff/{staff}/roles', [StaffController::class, 'assignRole']);
    Route::delete('staff/{staff}/roles/{role}', [StaffController::class, 'removeRole']);
    // Staff Password Reset (Admin)
    Route::post('staff/{staff}/reset-password', [StaffController::class, 'resetPassword'])->middleware('throttle:sensitive');

    // --- Staff Education Management ---
    Route::apiResource('staff-education', StaffEducationController::class);

    // --- Staff Document Management ---
    Route::post('staff-documents/bulk', [StaffDocumentController::class, 'bulkStore'])->middleware('throttle:sensitive');
    Route::apiResource('staff-documents', StaffDocumentController::class);
    Route::post('staff-documents/{staffDocument}/verify', [StaffDocumentController::class, 'verify']);
    Route::post('staff-documents/{staffDocument}/reject', [StaffDocumentController::class, 'reject']);
    Route::get('staff-documents/{staffDocument}/view', [StaffDocumentController::class, 'viewDocument']);
    Route::get('staff-documents/{staffDocument}/download', [StaffDocumentController::class, 'download']);

    // --- Staff Career History ---
    Route::get('staff/{staff}/career-history', [StaffCareerController::class, 'index']);
    Route::get('staff/{staff}/career-history/{id}', [StaffCareerController::class, 'show']);
    Route::post('staff/{staff}/career-history', [StaffCareerController::class, 'store']);

    // --- Staff Posting Management ---
    // Route::get('staff-postings/statistics', [StaffPostingController::class, 'statistics']);
    Route::get('staff/{staff}/postings', [StaffPostingController::class, 'indexByStaff']);
    Route::get('staff/{staff}/postings/active', [StaffPostingController::class, 'showActive']);
    Route::apiResource('staff-postings', StaffPostingController::class);
    Route::post('staff-postings/{staffPosting}/complete', [StaffPostingController::class, 'complete']);

    // --- User Management ---
    Route::prefix('user')->group(function () {
        Route::apiResource('users', UserController::class);
        Route::post('users/{user}/roles', [UserController::class, 'assignRole']);
        Route::delete('users/{user}/roles/{role}', [UserController::class, 'removeRole']);
    });

    // --- Role & Permission Management (RBAC) ---
    Route::apiResource('roles', RoleController::class);
    Route::post('roles/{role}/permissions/sync', [RoleController::class, 'syncPermissions']);
    Route::post('roles/{role}/permissions/attach', [RoleController::class, 'attachPermission']);
    Route::post('roles/{role}/permissions/detach', [RoleController::class, 'detachPermission']);
    Route::get('permissions', [PermissionController::class, 'index']);

    // --- Change Request Management ---
    Route::get('change-requests', [ChangeRequestController::class, 'index']);
    Route::post('change-requests/bulk-approve', [ChangeRequestController::class, 'bulkApprove'])->name('change-requests.bulk-approve');
    Route::post('change-requests/bulk-reject', [ChangeRequestController::class, 'bulkReject'])->name('change-requests.bulk-reject');
    Route::get('change-requests/{id}', [ChangeRequestController::class, 'show'])->whereNumber('id');
    Route::post('change-requests/{id}/approve', [ChangeRequestController::class, 'approve']);
    Route::post('change-requests/{id}/reject', [ChangeRequestController::class, 'reject']);

    // --- Complaint / Ticketing System ---
    // Fixed paths come before the resource routes so "unread-count" is not read as a ticket id.
    Route::get('complaints/unread-count', [ComplaintController::class, 'unreadCount']);
    Route::apiResource('complaints', ComplaintController::class)->except(['update']);
    Route::patch('complaints/{complaint}/status', [ComplaintController::class, 'updateStatus']);
    Route::get('complaints/{complaint}/messages', [ComplaintController::class, 'messagesSince']);
    Route::post('complaints/{complaint}/messages', [ComplaintController::class, 'addMessage']);
    Route::post('complaints/{complaint}/read', [ComplaintController::class, 'markRead']);

    // --- Generic Resources (Write) ---
    Route::post('{model}', [GenericController::class, 'store'])->where('model', 'zones|states|prisons|degree_types|rankings|levels|marital_statuses|statuses|work_distributions|training_institutes|directorates');
    Route::put('{model}/{id}', [GenericController::class, 'update'])->where('model', 'zones|states|prisons|degree_types|rankings|levels|marital_statuses|statuses|work_distributions|training_institutes|directorates');
    Route::delete('{model}/{id}', [GenericController::class, 'destroy'])->where('model', 'zones|states|prisons|degree_types|rankings|levels|marital_statuses|statuses|work_distributions|training_institutes|directorates');

});
