import type { RootScreenProps } from '../navigation/types';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReportFilter } from '../api/managerApi';
import { useReports } from '../hooks/useReports';
import { TopBar } from '../components/TopBar';
import { IconButton } from '../components/IconButton';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';
import { ReportDateFilter } from '../components/ReportDateFilter';
import {
  MetricGrid,
  HorizontalBars,
  ReportCharts,
} from '../components/ReportCharts';
import { formatCurrency } from '../utils/currency';
import { statusLabels } from '../utils/appointments';
import { ui } from '../theme';

export function ReportsScreen({ navigation }: RootScreenProps<'Reports'>) {
  const [filter, setFilter] = useState<ReportFilter>('7');
  const result = useReports(filter);
  const { csv, preview, setPreview, exporting, exportCsv } = result;
  const data = result.data;
  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <TopBar
        title="Báo cáo"
        manager
        left={
          <IconButton
            name="arrow-left"
            label="Quay lại tài khoản"
            onPress={navigation.goBack}
          />
        }
      />
      <ScrollView contentContainerStyle={ui.managerContent}>
        <ReportDateFilter value={filter} onChange={setFilter} />
        <Text style={ui.meta}>
          Thống kê theo ngày hẹn tại Việt Nam. Doanh thu chỉ tính lịch hoàn
          thành. Thực thu chỉ tính các lịch có phiếu thanh toán.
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
            [
              'Thực thu',
              data?.collected == null ? '—' : formatCurrency(data.collected),
            ],
            ['Đã hủy', data?.statusCounts.cancelled ?? '—'],
            ['Khách đã sử dụng dịch vụ', data?.uniqueCustomerCount ?? '—'],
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
            <View style={ui.managerCard}>
              <Text style={ui.heading}>Phân bố trạng thái</Text>
              <HorizontalBars
                values={Object.entries(statusLabels).map(([key, label]) => [
                  label,
                  data.statusCounts[key] || 0,
                ])}
              />
            </View>
            <ReportCharts
              data={data}
              range={typeof filter === 'string' ? undefined : filter}
            />
            <ActionButton
              title={preview ? 'Ẩn dữ liệu CSV' : 'Xem dữ liệu CSV'}
              variant="secondary"
              disabled={result.loading}
              loading={exporting}
              onPress={() => (preview ? setPreview(false) : exportCsv(false))}
            />
            {preview ? (
              <View style={ui.managerCard}>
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
