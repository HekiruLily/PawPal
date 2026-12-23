import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, sizes, ui } from '../theme';
import { calendarDateLabel, storeDate } from '../utils/appointments';
import { ActionButton } from './ActionButton';
import { BottomSheetModal } from './BottomSheetModal';
import { IconButton } from './IconButton';

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function AppointmentDateFilter({
  date,
  onChange,
}: {
  date: string;
  onChange: (date: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => storeDate().slice(0, 7));

  return (
    <>
      <View style={ui.wrap}>
        <ActionButton
          title={date ? calendarDateLabel(date) : 'Chọn ngày'}
          accessibilityLabel={
            date ? `Đổi ngày, ${calendarDateLabel(date)}` : 'Chọn ngày'
          }
          icon="calendar"
          variant="secondary"
          size="small"
          onPress={() => {
            Keyboard.dismiss();
            setMonth((date || storeDate()).slice(0, 7));
            setVisible(true);
          }}
        />
        {date ? (
          <ActionButton
            title="Bỏ lọc ngày"
            variant="text"
            size="small"
            onPress={() => onChange('')}
          />
        ) : null}
      </View>
      <BottomSheetModal
        title="Chọn ngày hẹn"
        visible={visible}
        onClose={() => setVisible(false)}
      >
        <AppointmentCalendar
          date={date}
          month={month}
          onMonthChange={setMonth}
          onChange={value => {
            onChange(value);
            setVisible(false);
          }}
        />
        <ActionButton
          title="Đóng"
          variant="text"
          onPress={() => setVisible(false)}
        />
      </BottomSheetModal>
    </>
  );
}

export function AppointmentCalendar({
  date,
  month,
  onMonthChange,
  onChange,
}: {
  date: string;
  month: string;
  onMonthChange: (value: string) => void;
  onChange: (value: string) => void;
}) {
  const today = storeDate();
  const first = new Date(month + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const end = new Date(first);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const days = end.getUTCDate();
  const weeks = Array.from(
    { length: Math.ceil((offset + days) / 7) },
    (_, row) =>
      Array.from({ length: 7 }, (_, col) => row * 7 + col + 1 - offset),
  );

  function moveMonth(step: number) {
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + step);
    if (next.getUTCFullYear() >= 1 && next.getUTCFullYear() <= 9999) {
      onMonthChange(next.toISOString().slice(0, 7));
    }
  }

  return (
    <>
      <View style={ui.between}>
        <IconButton
          name="chevron-left"
          label="Tháng trước"
          onPress={() => moveMonth(-1)}
        />
        <Text accessibilityRole="header" style={ui.heading}>
          {`Tháng ${first.getUTCMonth() + 1}/${first.getUTCFullYear()}`}
        </Text>
        <IconButton
          name="chevron-right"
          label="Tháng sau"
          onPress={() => moveMonth(1)}
        />
      </View>
      <View style={styles.calendar}>
        <View style={styles.week}>
          {weekdays.map(day => (
            <Text key={day} style={styles.weekday}>
              {day}
            </Text>
          ))}
        </View>
        {weeks.map((week, row) => (
          <View key={month + '-w' + row} style={styles.week}>
            {week.map(day => {
              if (day < 1 || day > days) {
                return <View key={day} style={styles.cell} />;
              }
              const value = month + '-' + String(day).padStart(2, '0');
              const selected = value === date;
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={'Ngày ' + calendarDateLabel(value)}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.cell,
                    value === today && !selected && styles.today,
                    selected && styles.selected,
                    pressed && ui.pressed,
                  ]}
                  onPress={() => onChange(value)}
                >
                  <Text style={[ui.body, selected && ui.chipTextSelected]}>
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: 4 },
  week: { flexDirection: 'row' },
  weekday: { ...ui.meta, flex: 1, textAlign: 'center', paddingVertical: 4 },
  cell: {
    flex: 1,
    minHeight: sizes.touch,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
  },
  today: { borderWidth: 1, borderColor: colors.button },
  selected: { backgroundColor: colors.button },
});
