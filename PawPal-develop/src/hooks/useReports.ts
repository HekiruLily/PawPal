import { useCallback, useRef, useState } from 'react';
import { Share } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { managerApi, ReportPeriod } from '../api/managerApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../utils/errors';

export function useReports(period: ReportPeriod = '7') {
  const [preview, setPreview] = useState(false);
  const result = useApiData(
    () => managerApi.getReportSummary(period),
    period,
    null,
    PREVIEW_FRESH_MS,
  );
  const { user } = useAuth();
  const csvScope = `${user?.uid}:${user?.role}:${period}`;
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
      const value = await managerApi.getReportCsv(period);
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
  return { ...result, csv, preview, setPreview, exporting, exportCsv };
}
