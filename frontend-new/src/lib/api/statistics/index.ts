// Types
export type {
  StatItem,
  OverviewStats,
  AppointmentTrends,
  AppointmentTrendsSummary,
  StateYearTrend,
  AllStatistics,
  StatisticsFilters,
  StatisticsSection,
  StatisticsSections,
  GenericData,
  Zone,
  State,
  Ranking,
  Level,
  MaritalStatus,
} from "./types";

export { CHART_COLORS, getChartColor, formatNumber } from "./types";

// Service and hooks
export {
  statisticsService,
  statisticsQueryKeys,
  useAllStatistics,
  useStatisticsSection,
  useGenderStats,
  useMaritalStatusStats,
  useStateOfOriginStats,
  usePostingStateStats,
  useRankStats,
  useEducationTypeStats,
  useAppointmentTrends,
  useGenericData,
  // New hooks
  useInitialRankStats,
  useZoneStats,
  useAgeGroupsStats,
  usePrisonStats,
  useLgaStats,
  useDocumentVerificationStats,
  useDocumentExpiryStats,
  useRetirementEligibilityStats,
  usePromotionEligibilityStats,
} from "./statisticsService";
