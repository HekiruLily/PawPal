import React from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  VirtualizedList,
} from 'react-native';
import type {
  ReportDateRange,
  ReportPeriod,
  ReportSummary,
} from '../api/managerApi';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';
import { calendarDateLabel } from '../utils/appointments';
import { formatCurrency } from '../utils/currency';
import { ChipFilterBar } from './ChipFilterBar';

const periodLabels = {
  '7': '7 ngày',
  '30': '30 ngày',
  all: 'Tất cả',
  custom: 'Tùy chọn',
};

export function PeriodFilter({
  value,
  onChange,
  onCustom,
}: {
  value: ReportPeriod | 'custom';
  onChange: (value: ReportPeriod) => void;
  onCustom?: () => void;
}) {
  const options: (ReportPeriod | 'custom')[] = ['7', '30', 'all'];
  if (onCustom) options.push('custom');
  return (
    <ChipFilterBar
      label="Khoảng thời gian thống kê"
      inset={false}
      options={options.map(option => periodLabels[option])}
      value={periodLabels[value]}
      onChange={label => {
        const option = options.find(key => periodLabels[key] === label);
        if (option === 'custom') onCustom?.();
        else if (option) onChange(option);
      }}
    />
  );
}
export function MetricGrid({
  items,
}: {
  items: [label: string, value: string | number, action?: React.ReactNode][];
}) {
  return (
    <View style={styles.grid}>
      {items.map(([label, value, action], index) => (
        <View
          key={label}
          style={[
            styles.metric,
            index % 2 === 0 && styles.wide,
            index === 0 && styles.first,
          ]}
        >
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
          {action}
        </View>
      ))}
    </View>
  );
}
export function HorizontalBars({
  values,
  max = values.reduce((largest, [, value]) => Math.max(largest, value), 1),
}: {
  values: [name: string, value: number, label?: string][];
  max?: number;
}) {
  return (
    <View style={styles.bars}>
      {values.map(([name, value, label]) => (
        <View key={name} style={styles.barRow}>
          <View style={ui.between}>
            <Text style={styles.label}>{name}</Text>
            <Text style={styles.count}>{label ?? value}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(value / max) * 100}%` }]} />
          </View>
        </View>
      ))}
      {!values.length ? (
        <Text style={ui.meta}>Chưa có dữ liệu trong khoảng này.</Text>
      ) : null}
    </View>
  );
}

const dayMs = 86400000;
const appointmentColumnWidth = 45;
const revenueColumnWidth = 116;
const formatPercent = new Intl.NumberFormat('vi-VN', {
  style: 'percent',
  maximumFractionDigits: 1,
});

function DailyColumn({
  date,
  label,
  height,
  revenue = false,
}: {
  date: string;
  label: string | number;
  height: number;
  revenue?: boolean;
}) {
  const fullDate = calendarDateLabel(date);
  return (
    <View
      accessible
      accessibilityLabel={`${fullDate}, ${label}${revenue ? '' : ' lịch hẹn'}`}
      style={[styles.column, revenue && styles.revenueColumn]}
    >
      <Text style={styles.count} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
      <View style={styles.verticalTrack}>
        <View style={[styles.verticalFill, { height: `${height}%` }]} />
      </View>
      <Text style={styles.axis}>
        {revenue ? fullDate : fullDate.slice(0, 5)}
      </Text>
    </View>
  );
}

function RevenueBarChart({
  daily,
  range,
}: {
  daily: ReportSummary['daily'];
  range?: ReportDateRange;
}) {
  const max = daily.reduce((largest, day) => Math.max(largest, day.revenue), 0);
  if (!max) {
    return <Text style={ui.meta}>Chưa có doanh thu từ lịch hoàn thành.</Text>;
  }

  const from = range?.from ?? daily[0].date;
  const to = range?.to ?? daily[daily.length - 1].date;
  const start = Date.parse(`${from}T00:00:00Z`);
  const dayCount = (Date.parse(`${to}T00:00:00Z`) - start) / dayMs + 1;
  const revenueByDay = new Map(daily.map(day => [day.date, day.revenue]));

  return (
    <VirtualizedList
      horizontal
      data={start}
      contentContainerStyle={styles.daily}
      getItem={(firstDay: number, index) =>
        new Date(firstDay + index * dayMs).toISOString().slice(0, 10)
      }
      getItemCount={() => dayCount}
      getItemLayout={(_, index) => ({
        length: revenueColumnWidth,
        offset: revenueColumnWidth * index,
        index,
      })}
      keyExtractor={date => date}
      renderItem={({ item: date }) => {
        const amount = revenueByDay.get(date) ?? 0;
        return (
          <DailyColumn
            date={date}
            label={formatCurrency(amount)}
            height={(amount / max) * 100}
            revenue
          />
        );
      }}
    />
  );
}

function ServiceShareBar({
  counts,
}: {
  counts: ReportSummary['serviceCounts'];
}) {
  const services = Object.entries(counts).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'),
  );
  const total = services.reduce((sum, [, count]) => sum + count, 0);
  return (
    <HorizontalBars
      max={100}
      values={
        total
          ? services.map(([name, count]) => {
              const share = count / total;
              return [
                name,
                share * 100,
                `${count} lượt · ${formatPercent.format(share)}`,
              ];
            })
          : []
      }
    />
  );
}

export function ReportCharts({
  data,
  range,
}: {
  data: ReportSummary;
  range?: ReportDateRange;
}) {
  const max = data.daily.reduce(
    (largest, day) => Math.max(largest, day.appointments),
    1,
  );
  return (
    <>
      <View style={styles.card}>
        <Text style={ui.heading}>Lịch hẹn theo ngày</Text>
        <Text style={ui.meta}>Lịch đang mở và đã hoàn thành</Text>
        {data.daily.length ? (
          <FlatList
            horizontal
            data={data.daily}
            contentContainerStyle={styles.daily}
            keyExtractor={day => day.date}
            renderItem={({ item: day }) => (
              <DailyColumn
                date={day.date}
                label={day.appointments}
                height={(day.appointments / max) * 100}
              />
            )}
          />
        ) : (
          <Text style={ui.meta}>Chưa có lịch trong khoảng này.</Text>
        )}
      </View>
      <View style={styles.card}>
        <Text style={ui.heading}>Doanh thu theo ngày</Text>
        <RevenueBarChart daily={data.daily} range={range} />
      </View>
      <View style={styles.card}>
        <Text style={ui.heading}>Dịch vụ phổ biến</Text>
        <ServiceShareBar counts={data.serviceCounts} />
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  wide: { width: '54%' },
  first: { backgroundColor: colors.surface },
  metric: {
    width: '43%',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingVertical: 9,
    paddingHorizontal: 10,
    gap: 4,
  },
  label: { ...ui.meta, fontSize: 11, flexShrink: 1 },
  value: { ...ui.heading, fontSize: 17 },
  card: { ...ui.card, borderRadius: 15, padding: 12 },
  count: { ...ui.body, fontSize: 12, fontFamily: fonts.extraBold },
  bars: { gap: 8 },
  barRow: { gap: 5 },
  track: {
    height: 5,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  fill: { height: 5, backgroundColor: colors.teal, borderRadius: 5 },
  daily: { paddingTop: 9 },
  column: { width: appointmentColumnWidth, gap: 5, alignItems: 'center' },
  revenueColumn: { width: revenueColumnWidth, paddingHorizontal: 5 },
  verticalTrack: {
    height: 85,
    width: 19,
    borderRadius: 5,
    backgroundColor: colors.surface,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  verticalFill: {
    backgroundColor: colors.teal,
    width: '100%',
    borderRadius: 5,
  },
  axis: { ...ui.meta, fontSize: 9 },
});
