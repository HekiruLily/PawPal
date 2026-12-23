import React from 'react';
import { Pressable, View, StyleSheet, Text } from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { BottomSheetModal } from './BottomSheetModal';
import { ActionButton } from './ActionButton';
import { FormField } from './FormField';
import { storeDate, validBookingDate } from '../utils/appointments';
import { colors, ui } from '../theme';
export function BookingDatePicker({
  date,
  dateValid,
  onChange,
  isClosed,
}: {
  date: string;
  isClosed?: (day: string) => boolean;
  dateValid: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <Text style={ui.label}>Ngày hẹn</Text>
      <View style={styles.days}>
        {Array.from({ length: 5 }, (_, index) =>
          storeDate(new Date(Date.now() + index * 86400000)),
        ).map((value, index) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={`Ngày ${value.slice(8)}/${value.slice(5, 7)}`}
            accessibilityState={{
              selected: date === value,
              disabled: isClosed?.(value),
            }}
            disabled={isClosed?.(value)}
            onPress={() => onChange(value)}
            style={[
              styles.day,
              date === value && styles.selected,
              isClosed?.(value) && styles.closed,
            ]}
          >
            <Text style={[styles.caption, date === value && styles.on]}>
              {index === 0
                ? 'Nay'
                : index === 1
                ? 'Mai'
                : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][
                    new Date(`${value}T00:00:00Z`).getUTCDay()
                  ]}
            </Text>
            <Text style={[styles.date, date === value && styles.on]}>
              {value.slice(8)}
            </Text>
          </Pressable>
        ))}
      </View>
      <FormField
        label="Hoặc chọn ngày (năm-tháng-ngày)"
        value={date}
        onChangeText={onChange}
        placeholder="2026-12-01"
        maxLength={10}
        error={dateValid ? '' : 'Chọn ngày hợp lệ từ hôm nay trở đi.'}
      />
    </>
  );
}
const displayDate = (value: string) => value.split('-').reverse().join('/');
export function CalendarField({
  label,
  date,
  onChange,
  disabled = false,
}: {
  label: string;
  date: string;
  onChange: (date: string) => void;
  disabled?: boolean;
}) {
  const [visible, setVisible] = React.useState<boolean | undefined>(undefined);
  const [pending, setPending] = React.useState(date);
  const [month, setMonth] = React.useState(storeDate().slice(0, 7));
  const [year, number] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const today = storeDate();
  function shift(delta: number) {
    setMonth(
      new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7),
    );
  }
  return (
    <>
      <View style={ui.field}>
        <Text style={ui.label}>{label}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Mở lịch chọn ngày"
          accessibilityValue={{ text: displayDate(date) }}
          accessibilityState={{ expanded: !!visible, disabled }}
          disabled={disabled}
          style={[ui.input, ui.between, styles.calendar]}
          onPress={() => {
            const initial = validBookingDate(date) ? date : today;
            setMonth(initial.slice(0, 7));
            setPending(initial);
            setVisible(true);
          }}
        >
          <Text style={ui.body}>{displayDate(date)}</Text>
          <Feather name="calendar" size={18} color={colors.ink} />
        </Pressable>
        {!validBookingDate(date) ? (
          <Text style={ui.error}>Chọn ngày hợp lệ từ hôm nay trở đi.</Text>
        ) : null}
      </View>
      {visible !== undefined ? (
        <BottomSheetModal
          visible={visible}
          title="Chọn ngày nghỉ"
          onClose={() => setVisible(false)}
        >
          <View style={ui.between}>
            {[-1, 0, 1].map(delta => {
              if (!delta)
                return (
                  <Text
                    key={0}
                    accessibilityLiveRegion="polite"
                    style={ui.heading}
                  >
                    Tháng {number}/{year}
                  </Text>
                );
              const blocked =
                delta < 0 ? month <= today.slice(0, 7) : month === '9999-12';
              return (
                <Pressable
                  key={delta}
                  accessibilityRole="button"
                  accessibilityLabel={delta < 0 ? 'Tháng trước' : 'Tháng sau'}
                  disabled={blocked}
                  accessibilityState={{ disabled: blocked }}
                  onPress={() => shift(delta)}
                  style={[styles.arrow, blocked && styles.closed]}
                >
                  <Feather
                    name={delta < 0 ? 'chevron-left' : 'chevron-right'}
                    color={colors.ink}
                    size={21}
                  />
                </Pressable>
              );
            })}
          </View>
          <View style={styles.grid}>
            {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map(d => (
              <Text key={d} style={[ui.label, styles.weekday]}>
                {d}
              </Text>
            ))}
            {Array.from({ length: first + count }, (_, i) => {
              const day = i - first + 1;
              if (day < 1) return <View key={i} style={styles.cell} />;
              const value = month + '-' + String(day).padStart(2, '0');
              const blocked = value < today;
              const selected = pending === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={'Ngày ' + displayDate(value)}
                  accessibilityState={{ selected, disabled: blocked }}
                  disabled={blocked}
                  style={[
                    styles.cell,
                    selected && styles.selected,
                    blocked && styles.closed,
                  ]}
                  onPress={() => setPending(value)}
                >
                  <Text style={[ui.body, selected && styles.on]}>{day}</Text>
                </Pressable>
              );
            })}
          </View>
          <ActionButton
            title="Chọn ngày"
            disabled={!validBookingDate(pending) || !pending.startsWith(month)}
            onPress={() => {
              if (validBookingDate(pending) && pending.startsWith(month)) {
                onChange(pending);
                setVisible(false);
              }
            }}
          />
          <ActionButton
            title="Hủy"
            variant="text"
            onPress={() => setVisible(false)}
          />
        </BottomSheetModal>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  calendar: { backgroundColor: colors.white },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.28%', textAlign: 'center', paddingBottom: 8 },
  cell: {
    width: '14.28%',
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  arrow: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closed: { opacity: 0.45 },
  days: { flexDirection: 'row', gap: 6 },
  caption: { ...ui.meta, fontSize: 11 },
  date: { ...ui.heading, fontSize: 17 },
  on: { color: colors.on },
  day: {
    flex: 1,
    minWidth: 0,
    minHeight: 51,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.card,
    paddingVertical: 4,
    gap: 3,
  },
  selected: { borderColor: colors.button, backgroundColor: colors.button },
});
