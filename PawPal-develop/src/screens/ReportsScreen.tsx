import React, { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { managerApi } from '../api/managerApi';
import { useApiData } from '../hooks/useApiData';
import { useToast } from '../context/ToastContext';
import { TopBar } from '../components/TopBar';
import { IconButton } from '../components/IconButton';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import {
  PeriodFilter,
  MetricGrid,
  HorizontalBars,
  ReportCharts,
} from '../components/ReportCharts';
import { formatCurrency } from '../utils/currency';
import { statusLabels } from '../utils/appointments';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/errors';
import { ui } from '../theme';

export function ReportsScreen({ navigation }: { navigation: any }) {
  const [period, setPeriod] = useState('7');
  const [preview, setPreview] = useState(false);
  const result = useApiData(() => managerApi.getReportSummary(period), period);
  const { user } = useAuth();
  const csvScope = `${user?.uid}:${period}`;
  const current = useRef({ scope: csvScope, generation: 0, active: true });
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState({ scope: '', text: '' });
  useFocusEffect(
    useCallback(() => {
      const request = current.current;
      request.scope = csvScope;
      request.active = true;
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
  const data = result.data;
  const csv = exported.scope === csvScope ? exported.text : '';
  async function exportCsv(share: boolean) {
    if (exporting) return;
    const request = current.current;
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
      if (request.active && request.scope === scope)
        showError(errorMessage(reason));
    } finally {
      if (request.active && request.generation === generation)
        setExporting(false);
    }
  }
  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Báo cáo"
        manager
        right={
          <IconButton
            name="arrow-left"
            label="Quay lại tài khoản"
            onPress={navigation.goBack}
          />
        }
      />
      <ScrollView contentContainerStyle={ui.content}>
        <PeriodFilter value={period} onChange={setPeriod} />
        <Text style={ui.meta}>
          Thống kê theo ngày hẹn tại Việt Nam. Doanh thu chỉ tính lịch hoàn
          thành.
        </Text>
        <DataState
          loading={result.loading}
          error={result.error}
          onRetry={result.reload}
        />
        <MetricGrid
          items={[
            ['Tổng lịch hẹn', data?.totalAppointments ?? '—'],
            ['Hoàn thành', data?.statusCounts.completed ?? '—'],
            ['Doanh thu', data ? formatCurrency(data.revenue) : '—'],
            ['Đã hủy', data?.statusCounts.cancelled ?? '—'],
          ]}
        />
        <ActionButton
          title="Chia sẻ CSV"
          icon="download"
          disabled={!data || result.loading}
          loading={exporting}
          onPress={() => exportCsv(true)}
        />
        {data ? (
          <>
            <View style={ui.card}>
              <Text style={ui.heading}>Trạng thái lịch hẹn</Text>
              <HorizontalBars
                values={Object.entries(statusLabels).map(([key, label]) => [
                  label,
                  data.statusCounts[key] || 0,
                ])}
              />
            </View>
            <ReportCharts data={data} />
            <ActionButton
              title={preview ? 'Ẩn dữ liệu CSV' : 'Xem dữ liệu CSV'}
              variant="secondary"
              loading={exporting}
              onPress={() => (preview ? setPreview(false) : exportCsv(false))}
            />
            {preview ? (
              <View style={ui.card}>
                <ScrollView horizontal>
                  <Text selectable style={ui.meta}>
                    {csv}
                  </Text>
                </ScrollView>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
