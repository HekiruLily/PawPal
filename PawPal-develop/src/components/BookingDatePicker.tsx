import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.days}
      >
        {Array.from({ length: 5 }, (_, index) =>
          storeDate(new Date(Date.now() + index * 86400000)),
        ).map((value, index) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: date === value }}
            onPress={() => onChange(value)}
            style={[styles.day, date === value && styles.selected]}
          >
            <Text style={ui.meta}>
              {index === 0
                ? 'Hôm nay'
                : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][
                    new Date(`${value}T00:00:00Z`).getUTCDay()
                  ]}
            </Text>
            <Text style={ui.heading}>
              {value.slice(8)}/{value.slice(5, 7)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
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
  days: { gap: 7 },
  day: {
    minWidth: 70,
    minHeight: 69,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.card,
    padding: 8,
    gap: 3,
  },
  selected: { borderColor: colors.tealDark, backgroundColor: colors.tealLight },
});
