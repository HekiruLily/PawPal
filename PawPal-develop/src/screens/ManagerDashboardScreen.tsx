import type { ManagerScreenProps } from '../navigation/types';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from 'react-native-vector-icons/Feather';
import { AppointmentDetails } from '../components/AppointmentDetails';
import { StatusPill } from '../components/StatusPill';
import type { ReportPeriod } from '../api/managerApi';
import { useManagerStats } from '../hooks/useManagerStats';
import { useAppointments } from '../hooks/useAppointments';
import {
  storeDate,
  timeLabel,
  appointmentServices,
  effectiveStatus,
} from '../utils/appointments';
import { formatCurrency } from '../utils/currency';
import { TopBar } from '../components/TopBar';
import { IconButton } from '../components/IconButton';
import { ActionButton } from '../components/ActionButton';
import { DataState } from '../components/DataState';

import {
  PeriodFilter,
  MetricGrid,
  ReportCharts,
} from '../components/ReportCharts';
import { ROUTES } from '../navigation/routes';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';

export function ManagerDashboardScreen({
  navigation,
}: ManagerScreenProps<'Overview'>) {
  const [period, setPeriod] = useState<ReportPeriod>('7');
  const [detail, setDetail] = useState<number | null>(null);
  const openQueue = (pending: boolean, todayOnly = false) =>
    navigation.navigate(ROUTES.APPOINTMENTS, {
      pending,
      today: todayOnly,
      request: Date.now(),
    });
  const data = useManagerStats(period);
  const appointments = useAppointments(true, { view: 'agenda', size: 10 });
  const report = data.data;
  const petCountUnavailable = report?.petCount === null;
  const today = appointments.items
    .filter(
      item =>
        item.startTime.slice(0, 10) === storeDate() &&
        ['pending', 'confirmed', 'completed'].includes(effectiveStatus(item)),
    )
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <TopBar
        title="Tổng quan"
        brand
        subtitle="Quản lý PawPal"
        manager
        right={
          <IconButton
            name="bell"
            label="Lịch hẹn cần xử lý"
            badge={report?.pendingAppointments}
            onPress={() => openQueue(true)}
          />
        }
      />
      <ScrollView contentContainerStyle={ui.managerContent}>
        <View style={styles.priority}>
          <View style={ui.row}>
            <View style={styles.brand}>
              <Feather name="calendar" size={19} color={colors.tealDark} />
            </View>
            <View style={ui.grow}>
              <Text style={styles.date}>
                {storeDate().split('-').reverse().join('/')}
              </Text>
              <Text style={ui.heading}>Lịch hẹn cần xử lý</Text>
            </View>
          </View>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chờ xác nhận"
              style={[styles.tile, styles.pending]}
              onPress={() => openQueue(true)}
            >
              <View style={ui.grow}>
                <Text style={[styles.count, styles.light]}>
                  {report?.pendingAppointments ?? '—'}
                </Text>
                <Text style={[styles.label, styles.light]}>Chờ xác nhận</Text>
              </View>
              <Feather name="chevron-right" color={colors.on} size={17} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Lịch hôm nay"
              style={styles.tile}
              onPress={() => openQueue(false, true)}
            >
              <View style={ui.grow}>
                <Text style={styles.count}>
                  {report
                    ? report.daily.find(day => day.date === storeDate())
                        ?.appointments ?? 0
                    : '—'}
                </Text>
                <Text style={styles.label}>Lịch hôm nay</Text>
              </View>
              <Feather name="chevron-right" size={17} color={colors.ink} />
            </Pressable>
          </View>
        </View>
        <View style={styles.row}>
          {(
            [
              ['Dịch vụ', ROUTES.SERVICES, 'scissors'],
              ['Nhân viên', ROUTES.GROOMERS, 'users'],
              ['Báo cáo', ROUTES.REPORTS, 'bar-chart-2'],
            ] as const
          ).map(([label, target, icon]) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={styles.link}
              onPress={() => navigation.navigate(target)}
            >
              <Feather name={icon} size={17} color={colors.tealDark} />
              <Text style={styles.label}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={ui.between}>
          <Text style={ui.heading}>Lịch hôm nay</Text>
          <ActionButton
            title="Xem tất cả ›"
            variant="text"
            size="small"
            onPress={() => openQueue(false)}
          />
        </View>
        <DataState
          loading={appointments.loading}
          error={appointments.error}
          onRetry={appointments.reload}
        />
        {today.map(item => (
          <Pressable
            key={item.aid}
            accessibilityRole="button"
            style={styles.compact}
            onPress={() => setDetail(item.aid)}
          >
            <Text style={styles.time}>{timeLabel(item.startTime)}</Text>
            <View style={ui.grow}>
              <Text style={styles.pet}>{item.petName}</Text>
              <Text style={styles.summary}>
                {appointmentServices(item)} · {item.groomerName}
              </Text>
            </View>
            <StatusPill status={effectiveStatus(item)} />
          </Pressable>
        ))}
        {!appointments.loading && !appointments.error && !today.length ? (
          <View style={ui.managerCard}>
            <Text style={ui.meta}>Hôm nay chưa có lịch hẹn.</Text>
          </View>
        ) : null}
        <Text style={ui.heading}>Thống kê</Text>
        <PeriodFilter value={period} onChange={setPeriod} />
        <DataState
          loading={data.loading}
          error={data.error}
          onRetry={data.reload}
        />
        <MetricGrid
          items={[
            [
              'Doanh thu trong kỳ',
              report ? formatCurrency(report.revenue) : '—',
            ],
            ['Hoàn thành trong kỳ', report?.statusCounts.completed ?? '—'],
            ['Khách hàng', report?.customerCount ?? '—'],
            [
              'Thú cưng',
              petCountUnavailable ? 'Chưa tải được' : report?.petCount ?? '—',
              petCountUnavailable && (
                <ActionButton
                  title="Thử lại"
                  accessibilityLabel="Thử lại tổng thú cưng"
                  variant="text"
                  size="small"
                  disabled={data.loading}
                  onPress={data.reload}
                />
              ),
            ],
          ]}
        />
        <Text style={ui.meta}>Doanh thu tính theo các lịch đã hoàn thành.</Text>
        {report ? <ReportCharts data={report} /> : null}
      </ScrollView>
      <AppointmentDetails
        item={today.find(item => item.aid === detail) ?? null}
        onClose={() => setDetail(null)}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  brand: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priority: {
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#EDC466',
    padding: 13,
    gap: 10,
    backgroundColor: colors.hero,
    experimental_backgroundImage: colors.heroGradient,
  },
  date: { ...ui.meta, fontSize: 12, color: colors.heroInk },
  row: { flexDirection: 'row', gap: 7 },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    borderRadius: 12,
    padding: 9,
    minHeight: 65,
    backgroundColor: '#FFF9E9',
  },
  pending: { backgroundColor: colors.button },
  light: { color: colors.on },
  count: { ...ui.heading, fontSize: 22, lineHeight: 25 },
  label: { fontFamily: fonts.bold, fontSize: 11, color: colors.ink },
  link: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  compact: {
    ...ui.managerCard,
    ...ui.row,
    borderRadius: 12,
    padding: 7,
    minHeight: 54,
    gap: 6,
  },
  time: { ...ui.heading, color: colors.tealDark, fontSize: 12 },
  pet: { ...ui.heading, fontSize: 12 },
  summary: { ...ui.meta, fontSize: 10, lineHeight: 14 },
});
