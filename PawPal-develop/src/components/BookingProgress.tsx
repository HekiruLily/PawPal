import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, ui } from '../theme';
import { fonts } from '../theme/typography';
const stages = ['Thú cưng', 'Dịch vụ', 'Ngày giờ', 'Xác nhận'];
export function BookingProgress({ step }: { step: number }) {
  return (
    <>
      <Text style={styles.step}>
        Bước {step + 1}/4 · {stages[step]}
      </Text>
      <View style={styles.progress}>
        {stages.map((stage, index) => (
          <View
            key={stage}
            style={[styles.bar, index <= step && styles.barOn]}
          />
        ))}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  progress: { ...ui.row, gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 4, backgroundColor: colors.line },
  barOn: { backgroundColor: colors.teal },
  step: { ...ui.meta, fontSize: 12, fontFamily: fonts.bold },
});
