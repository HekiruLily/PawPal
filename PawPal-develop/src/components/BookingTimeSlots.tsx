import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Slot } from '../api/appointmentApi';
import { timeLabel } from '../utils/appointments';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';
export function BookingTimeSlots({
  slots,
  selected,
  onSelect,
}: {
  slots: Slot[];
  selected: Slot | null;
  onSelect: (value: Slot) => void;
}) {
  return (
    <>
      <Text style={ui.heading}>Giờ còn trống</Text>
      <View style={styles.grid}>
        {slots
          .filter(
            (value, index, list) =>
              list.findIndex(entry => entry.startTime === value.startTime) ===
              index,
          )
          .map(value => (
            <Pressable
              key={value.startTime}
              accessibilityRole="radio"
              accessibilityState={{
                checked: selected?.startTime === value.startTime,
              }}
              style={[
                styles.time,
                selected?.startTime === value.startTime && styles.selected,
              ]}
              onPress={() => onSelect(value)}
            >
              <Text
                style={[
                  styles.price,
                  selected?.startTime === value.startTime && styles.on,
                ]}
              >
                {timeLabel(value.startTime)}
              </Text>
            </Pressable>
          ))}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  on: { color: colors.on },
  time: {
    width: '31.5%',
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  selected: { borderColor: colors.button, backgroundColor: colors.button },
  price: { ...ui.body, fontSize: 13, fontFamily: fonts.bold },
});
