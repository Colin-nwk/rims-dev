<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StatisticsFilterRequest;
use App\Services\StatisticsService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;

/**
 * Every action accepts the filters listed in StatisticsFilterRequest.
 */
class StatisticsController extends Controller
{
    use ApiResponseTrait;

    public function __construct(protected StatisticsService $statisticsService) {}

    /**
     * All statistics, or only one tab's with ?section=overview|demographics|locations|ranks|eligibility|documents.
     */
    public function index(StatisticsFilterRequest $request): JsonResponse
    {
        $section = $request->validated('section');

        return $this->successResponse($section
            ? $this->statisticsService->getSection($section, $request->filters())
            : $this->statisticsService->getAll($request->filters()));
    }

    public function gender(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getGenderStats($request->filters()));
    }

    public function maritalStatus(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getMaritalStatusStats($request->filters()));
    }

    public function stateOfOrigin(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getStateOfOriginStats($request->filters()));
    }

    public function postingState(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getPostingStateStats($request->filters()));
    }

    public function postingCategory(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getPostingCategoryStats($request->filters()));
    }

    public function zone(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getZoneStats($request->filters()));
    }

    public function rank(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getRankStats($request->filters()));
    }

    public function initialRank(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getInitialRankStats($request->filters()));
    }

    public function level(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getLevelStats($request->filters()));
    }

    public function department(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getDepartmentStats($request->filters()));
    }

    public function staffStatus(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getStaffStatusStats($request->filters()));
    }

    public function educationType(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getEducationTypeStats($request->filters()));
    }

    public function appointmentTrends(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getAppointmentTrends($request->filters()));
    }

    public function ageGroups(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getAgeGroupsStats($request->filters()));
    }

    public function prison(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getPrisonStats($request->filters()));
    }

    public function lga(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getLgaStats($request->filters()));
    }

    public function documentVerification(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getDocumentVerificationStats($request->filters()));
    }

    public function documentExpiry(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getDocumentExpiryStats($request->filters()));
    }

    public function retirementEligibility(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getRetirementEligibilityStats($request->filters()));
    }

    public function promotionEligibility(StatisticsFilterRequest $request): JsonResponse
    {
        return $this->successResponse($this->statisticsService->getPromotionEligibilityStats($request->filters()));
    }
}
