import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { statusLabels } from '../utils/appointments';
import { fonts } from '../theme/typography';

const palette: Record<string, { background: string; color: string }> = {
  pending: { background: colors.waiting, color: colors.waitingText },
  confirmed: { background: colors.tealLight, color: colors.tealDark },
  completed: { background: colors.surface, color: colors.ink },
  cancelled: { background: colors.closedSurface, color: colors.closedText },
  rejected: { background: colors.closedSurface, color: colors.closedText },
  expired: { background: colors.closedSurface, color: colors.closedText },
};

export function StatusPill({ status }: { status: string }) {
  const style = palette[status?.toLowerCase()] || palette.pending;
  return (
    <View style={[styles.pill, { backgroundColor: style.background }]}>
      <View style={[styles.dot, { backgroundColor: style.color }]} />
      <Text style={[styles.text, { color: style.color }]}>
        {statusLabels[status?.toLowerCase()] || status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 6, height: 6, borderRadius: 3 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  text: { fontSize: 11, fontFamily: fonts.extraBold },
});
