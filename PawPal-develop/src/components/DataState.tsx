import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from './ActionButton';
import { colors, ui } from '../theme';

export function DataState({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  if (loading)
    return (
      <ActivityIndicator
        style={ui.loader}
        color={colors.button}
        accessibilityLabel="Đang tải dữ liệu"
      />
    );
  if (!error) return null;
  return (
    <View style={ui.errorBox}>
      <Text accessibilityRole="alert" style={ui.error}>
        {error}
      </Text>
      <ActionButton
        title="Thử lại"
        variant="secondary"
        size="small"
        onPress={onRetry}
      />
    </View>
  );
}

export function ListSkeleton() {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setShow(true), 150);
    return () => clearTimeout(timer);
  }, []);
  if (!show) return null;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Đang tải danh sách"
      style={ui.stack}
    >
      {[0, 1, 2].map(index => (
        <View key={index} style={styles.row}>
          <View style={styles.photo} />
          <View style={[ui.stack, ui.grow]}>
            <View style={styles.line} />
            <View style={[styles.line, styles.short]} />
          </View>
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  row: {
    ...ui.row,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
  },
  photo: {
    width: 76,
    height: 76,
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
  line: { height: 12, borderRadius: 6, backgroundColor: colors.line },
  short: { width: '60%' },
});
