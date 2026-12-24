import FontAwesome from 'react-native-vector-icons/FontAwesome';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../theme';

export function TopBar({
  title,
  right,
  left,
  brand,
  subtitle,
  manager = false,
}: {
  title: string;
  left?: React.ReactNode;
  brand?: boolean;
  subtitle?: string;
  right?: React.ReactNode;
  manager?: boolean;
}) {
  return (
    <View style={[styles.header, manager && styles.manager]}>
      {left}
      {brand && (
        <View style={styles.paw}>
          <FontAwesome name="paw" size={17} color={colors.ink} />
        </View>
      )}
      <View style={styles.heading}>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flex: 1, minWidth: 0 },
  subtitle: { ...typography.caption, fontSize: 11, color: colors.muted },
  paw: {
    width: 31,
    height: 31,
    borderRadius: 10,
    backgroundColor: colors.sun,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manager: { backgroundColor: colors.nav },
  header: {
    minHeight: 64,
    gap: 9,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.bg,
  },
  title: { ...typography.title, color: colors.ink },
});
