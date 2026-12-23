import React from 'react';
import Feather from 'react-native-vector-icons/Feather';
import {
  Pressable,
  StatusBar,
  Animated,
  Easing,
  Text,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopBar } from './TopBar';
import { IconButton } from './IconButton';
import { DataState } from './DataState';
import { ActionButton } from './ActionButton';
import { ui, colors, spacing } from '../theme';
import { useIsFocused } from '@react-navigation/native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useImageUpload } from '../hooks/useImageUpload';

type Props = {
  title: string;
  back: () => void;
  manager?: boolean;
  scrollToEndOnKeyboard?: boolean;
  state: { loading: boolean; error: string; reload: () => void };
  children: React.ReactNode;
};
export function StorePage({
  title,
  back,
  manager,
  scrollToEndOnKeyboard,
  state,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const progress = React.useRef(new Animated.Value(0)).current;
  const scroll = React.useRef<React.ElementRef<typeof Animated.ScrollView>>(null);
  const entered = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!focused || reduced) {
      progress.stopAnimation();
      // Keep the outgoing screen opaque while the new native view mounts.
      progress.setValue(1);
      entered.current = focused;
      return;
    }
    if (entered.current) return;
    progress.setValue(0);
    if (state.loading) return;
    const frame = requestAnimationFrame(() => {
      entered.current = true;
      // HTML enterView uses CSS ease-out on the body only.
      Animated.timing(progress, {
        toValue: 1,
        duration: 220,
        easing: Easing.bezier(0, 0, 0.58, 1),
        useNativeDriver: true,
      }).start();
    });
    return () => cancelAnimationFrame(frame);
  }, [focused, reduced, progress, state.loading]);
  React.useEffect(() => () => progress.stopAnimation(), [progress]);
  return (
    <KeyboardAvoidingView
      enabled={!!scrollToEndOnKeyboard}
      behavior="padding"
      style={[
        ui.screen,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <StatusBar barStyle="dark-content" />
      <TopBar
        title={title}
        manager={manager}
        left={<IconButton name="arrow-left" label="Quay lại" onPress={back} />}
      />
      <Animated.ScrollView
        ref={scroll}
        onLayout={
          scrollToEndOnKeyboard
            ? () => {
                if (Keyboard.isVisible()) {
                  scroll.current?.scrollToEnd({ animated: true });
                }
              }
            : undefined
        }
        style={
          reduced
            ? undefined
            : {
                opacity: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.4, 1],
                }),
                transform: [
                  {
                    translateY: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [6, 0],
                    }),
                  },
                ],
              }
        }
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={ui.content}
      >
        <DataState
          loading={state.loading}
          error={state.error}
          onRetry={state.reload}
        />
        {!state.loading && !state.error ? children : null}
      </Animated.ScrollView>
    </KeyboardAvoidingView>
  );
}
export function StoreCheckbox({
  label,
  checked,
  disabled,
  onPress,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      style={storeStyles.day}
      onPress={onPress}
    >
      <Text style={ui.label}>{label}</Text>
      <View style={[storeStyles.box, checked && storeStyles.checked]}>
        {checked ? (
          <Feather
            name="check"
            size={18}
            color={colors.on}
            accessible={false}
          />
        ) : null}
      </View>
    </Pressable>
  );
}
export function StorePhoto({ url }: { url?: string }) {
  return (
    <Image
      accessibilityLabel="Ảnh cửa hàng"
      style={storeStyles.photo}
      source={url ? { uri: url } : require('../../assets/images/boarding.jpg')}
    />
  );
}
export function ImagePickerButton({
  upload,
  onPick,
  disabled,
}: {
  upload: ReturnType<typeof useImageUpload>;
  onPick: (url: string) => void;
  disabled?: boolean;
}) {
  return (
    <View>
      <ActionButton
        icon="plus"
        variant="secondary"
        size="small"
        style={storeStyles.pick}
        title="Chọn ảnh từ thiết bị"
        loading={upload.uploading}
        disabled={disabled}
        onPress={async () => {
          const url = await upload.selectImage();
          if (url) onPick(url);
        }}
      />
      {upload.error ? <Text style={ui.error}>{upload.error}</Text> : null}
    </View>
  );
}
export function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={ui.between}>
      <Text style={[ui.body, storeStyles.flex]}>{label}</Text>
      <Text style={[ui.label, storeStyles.right]}>{value}</Text>
    </View>
  );
}
export const storeStyles = StyleSheet.create({
  box: {
    width: 21,
    height: 21,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  checked: { backgroundColor: colors.button, borderColor: colors.button },
  day: { ...ui.between, minHeight: 44 },
  input: { backgroundColor: colors.white },
  photo: {
    width: '100%',
    height: 165,
    borderRadius: spacing.radius,
    backgroundColor: colors.surface,
  },
  pick: {
    minHeight: 46,
    borderColor: colors.muted,
    borderStyle: 'dashed',
    backgroundColor: colors.nav,
  },
  flex: { flexShrink: 1 },
  right: { textAlign: 'right', flexShrink: 1 },
  green: { ...ui.label, color: colors.success },
  center: { textAlign: 'center' },
});
