import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { colors, sizes, spacing, ui } from '../theme';

export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Tìm kiếm',
  inset = true,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  inset?: boolean;
  onSubmitEditing?: () => void;
}) {
  return (
    <View style={[styles.wrap, !inset && styles.flush]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
        returnKeyType="search"
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xóa từ khóa"
          onPress={() => onChangeText('')}
          style={({ pressed }) => [styles.clear, pressed && ui.pressed]}
        >
          <Feather name="x" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flush: { marginHorizontal: 0, marginTop: 0, marginBottom: 0 },
  wrap: {
    marginHorizontal: spacing.lg,
    marginTop: 4,
    marginBottom: 10,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    ...ui.body,
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    color: colors.ink,
  },
  clear: {
    width: sizes.touch,
    height: sizes.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
