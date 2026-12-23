import { useCallback, useRef, useState } from 'react';
import { Share } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { managerApi, reportFilterQuery } from '../api/managerApi';
import type { ReportFilter } from '../api/managerApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../utils/errors';

export function useReports(filter: ReportFilter = '7') {
  const [preview, setPreview] = useState(false);
  const filterKey = reportFilterQuery(filter);
  const result = useApiData(
    () => managerApi.getReportSummary(filter),
    filterKey,
    null,
    // Only the preset periods are reused. Custom date ranges are always fetched again.
    typeof filter === 'string' ? PREVIEW_FRESH_MS : 0,
  );
  const { user } = useAuth();
  const csvScope = `${user?.uid}:${user?.role}:${filterKey}`;
  const current = useRef({
    scope: csvScope,
    generation: 0,
    active: true,
    exporting: false,
  });
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState({ scope: '', text: '' });
  useFocusEffect(
    useCallback(() => {
      const request = current.current;
      request.scope = csvScope;
      request.active = true;
      request.exporting = false;
      request.generation++;
      setPreview(false);
      setExporting(false);
      return () => {
        request.active = false;
        request.generation++;
      };
    }, [csvScope]),
  );
  const { showError } = useToast();
  const csv = exported.scope === csvScope ? exported.text : '';
  async function exportCsv(share: boolean) {
    const request = current.current;
    if (!request.active || request.scope !== csvScope || request.exporting)
      return;
    request.exporting = true;
    const generation = ++request.generation;
    const scope = csvScope;
    setExporting(true);
    try {
      const value = await managerApi.getReportCsv(filter);
      if (
        !request.active ||
        request.scope !== scope ||
        request.generation !== generation
      )
        return;
      setExported({ scope, text: value });
      if (share)
        await Share.share({
          title: 'PawPal · Báo cáo lịch hẹn.csv',
          message: value,
        });
      else setPreview(true);
    } catch (reason) {
      if (
        request.active &&
        request.scope === scope &&
        request.generation === generation
      )
        showError(errorMessage(reason));
    } finally {
      if (request.active && request.generation === generation) {
        request.exporting = false;
        setExporting(false);
      }
    }
  }
  return {
    ...result,
    csv,
    preview: preview && exported.scope === csvScope,
    setPreview,
    exporting,
    exportCsv,
  };
}
