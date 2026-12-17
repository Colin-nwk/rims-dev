<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Models\Staff;
use App\Services\DashboardService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    use ApiResponseTrait;

    public function __construct(protected DashboardService $dashboardService) {}

    /**
     * Organisation overview for administrators. Staff accounts have their own dashboard
     * and may not read organisation-wide figures.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user instanceof Staff) {
            return $this->errorResponse('The admin dashboard is only available to administrators.', 403);
        }

        return $this->successResponse($this->dashboardService->getStatsFor($user));
    }
}
