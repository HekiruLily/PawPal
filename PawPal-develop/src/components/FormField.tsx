import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { BottomSheetModal } from './BottomSheetModal';
import { colors, ui } from '../theme';

export function FormField({
  label,
  error,
  options,
  clock,
  compact,
  required,
  ...props
}: TextInputProps & {
  label: string;
  error?: string;
  options?: string[];
  clock?: boolean;
  compact?: boolean;
  required?: boolean;
}) {
  // Mount a time sheet only after its first tap, then keep its closing animation.
  const [expanded, setExpanded] = useState<boolean | undefined>(undefined);
  const [focused, setFocused] = useState(false);
  return (
    <View style={ui.field}>
      <Text
        style={[ui.label, compact && styles.compactLabel]}
        accessibilityLabel={required ? `${label}, bắt buộc` : label}
      >
        {label}
        {required ? <Text style={styles.required}> *</Text> : null}
      </Text>
      {options ? (
        <>
          <Pressable
            accessibilityRole="combobox"
            accessibilityLabel={required ? `${label}, bắt buộc` : label}
            accessibilityValue={{ text: props.value || '' }}
            accessibilityState={{
              expanded: !!expanded,
              disabled: props.editable === false,
            }}
            disabled={props.editable === false}
            onPress={() => setExpanded(value => !value)}
            style={[
              ui.input,
              styles.select,
              clock && styles.clock,
              expanded && styles.focused,
              error && ui.inputError,
            ]}
          >
            <Text style={ui.body}>{props.value}</Text>
            <Feather
              name={clock ? 'clock' : expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.ink}
            />
          </Pressable>
          {clock && expanded !== undefined ? (
            <BottomSheetModal
              visible={expanded}
              title={label}
              onClose={() => setExpanded(false)}
            >
              {expanded ? (
                <View style={styles.grid}>
                  {options.map(option => {
                    const chosen = option === props.value;
                    return (
                      <Pressable
                        key={option}
                        accessibilityRole="radio"
                        accessibilityLabel={option}
                        accessibilityState={{ checked: chosen }}
                        style={[styles.time, chosen && styles.selected]}
                        onPress={() => {
                          props.onChangeText?.(option);
                          setExpanded(false);
                        }}
                      >
                        <Text style={[ui.body, chosen && styles.on]}>
                          {option}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </BottomSheetModal>
          ) : expanded ? (
            <View style={styles.options}>
              {options.map(option => (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityLabel={option}
                  accessibilityState={{ checked: option === props.value }}
                  disabled={props.editable === false}
                  onPress={() => {
                    props.onChangeText?.(option);
                    setExpanded(false);
                  }}
                  style={styles.option}
                >
                  <Text style={ui.body}>{option}</Text>
                  {option === props.value ? (
                    <Feather name="check" size={18} color={colors.tealDark} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <TextInput
          placeholderTextColor={colors.muted}
          {...props}
          accessibilityLabel={required ? `${label}, bắt buộc` : label}
          onFocus={event => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          onBlur={event => {
            setFocused(false);
            props.onBlur?.(event);
          }}
          style={[
            ui.input,
            props.multiline && ui.multiline,
            focused && styles.focused,
            error && ui.inputError,
            props.style,
          ]}
        />
      )}
      {error ? (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  clock: { backgroundColor: colors.white },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  time: {
    width: '25%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  selected: { backgroundColor: colors.button },
  on: { color: colors.on },
  focused: {
    borderColor: colors.teal,
    outlineColor: colors.teal,
    outlineWidth: 1,
    outlineStyle: 'solid',
  },
  compactLabel: { fontSize: 12, lineHeight: 18 },
  required: { color: colors.danger },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  options: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  option: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
