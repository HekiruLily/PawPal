import { managerApi, ReportPeriod } from '../api/managerApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';

export function useManagerStats(period: ReportPeriod = '7') {
  return useApiData(
    () => managerApi.getDashboard(period),
    period,
    null,
    PREVIEW_FRESH_MS,
  );
}
