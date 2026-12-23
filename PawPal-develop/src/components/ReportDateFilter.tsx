import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ReportDateRange, ReportFilter } from '../api/managerApi';
import { ui } from '../theme';
import { calendarDateLabel, storeDate } from '../utils/appointments';
import { ActionButton } from './ActionButton';
import { AppointmentCalendar } from './AppointmentDateFilter';
import { BottomSheetModal } from './BottomSheetModal';
import { PeriodFilter } from './ReportCharts';

const fields = [
  { key: 'from', label: 'Từ ngày' },
  { key: 'to', label: 'Đến ngày' },
] as const;
const emptyRange = { from: '', to: '' };

export function ReportDateFilter({
  value,
  onChange,
}: {
  value: ReportFilter;
  onChange: (value: ReportFilter) => void;
}) {
  const range = typeof value === 'string' ? null : value;
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<ReportDateRange>(emptyRange);
  const [field, setField] = useState<keyof ReportDateRange>('from');
  const [month, setMonth] = useState(() => storeDate().slice(0, 7));
  const hasDates = Boolean(draft.from && draft.to);
  const reversed = hasDates && draft.from > draft.to;

  function open() {
    setDraft(range ?? emptyRange);
    setField('from');
    setMonth((range?.from || storeDate()).slice(0, 7));
    setVisible(true);
  }

  function selectField(key: keyof ReportDateRange) {
    setField(key);
    if (draft[key]) setMonth(draft[key].slice(0, 7));
  }

  function selectDate(date: string) {
    setDraft({ ...draft, [field]: date });
    if (field === 'from' && !draft.to) setField('to');
  }

  return (
    <>
      <PeriodFilter
        value={typeof value === 'string' ? value : 'custom'}
        onChange={onChange}
        onCustom={open}
      />
      {range ? (
        <Text style={ui.meta}>
          {calendarDateLabel(range.from)} – {calendarDateLabel(range.to)}
        </Text>
      ) : null}
      <BottomSheetModal
        title="Chọn khoảng ngày báo cáo"
        visible={visible}
        onClose={() => setVisible(false)}
      >
        <View style={ui.row}>
          {fields.map(({ key, label }) => {
            const date = draft[key]
              ? calendarDateLabel(draft[key])
              : 'Chọn ngày';
            return (
              <View key={key} style={styles.field}>
                <Text style={ui.label}>{label}</Text>
                <ActionButton
                  title={date}
                  accessibilityLabel={`${label}, ${date}`}
                  variant={field === key ? 'primary' : 'secondary'}
                  onPress={() => selectField(key)}
                />
              </View>
            );
          })}
        </View>
        {reversed ? (
          <Text accessibilityLiveRegion="polite" style={ui.error}>
            Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.
          </Text>
        ) : null}
        <AppointmentCalendar
          date={draft[field]}
          month={month}
          onMonthChange={setMonth}
          onChange={selectDate}
        />
        <ActionButton
          title="Áp dụng"
          disabled={!hasDates || reversed}
          onPress={() => {
            if (!hasDates || reversed) return;
            onChange(draft);
            setVisible(false);
          }}
        />
      </BottomSheetModal>
    </>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, gap: 4 },
});
