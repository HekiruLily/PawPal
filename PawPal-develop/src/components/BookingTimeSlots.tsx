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
      <View style={ui.wrap}>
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
              <Text style={styles.price}>{timeLabel(value.startTime)}</Text>
            </Pressable>
          ))}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  time: {
    minWidth: 72,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  selected: { borderColor: colors.tealDark, backgroundColor: colors.tealLight },
  price: { ...ui.body, fontSize: 13, fontFamily: fonts.bold },
});
