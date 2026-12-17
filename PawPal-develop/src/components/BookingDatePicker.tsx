import React from 'react';
import { Pressable, View, StyleSheet, Text } from 'react-native';
import { FormField } from './FormField';
import { storeDate } from '../utils/appointments';
import { colors, ui } from '../theme';
export function BookingDatePicker({
  date,
  dateValid,
  onChange,
}: {
  date: string;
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
            accessibilityState={{ selected: date === value }}
            onPress={() => onChange(value)}
            style={[styles.day, date === value && styles.selected]}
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
const styles = StyleSheet.create({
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
