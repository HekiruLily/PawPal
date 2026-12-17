import { managerApi, ReportPeriod } from '../api/managerApi';
import { useApiData } from './useApiData';

export function useManagerStats(period: ReportPeriod = '7') {
  return useApiData(() => managerApi.getDashboard(period), period);
}
