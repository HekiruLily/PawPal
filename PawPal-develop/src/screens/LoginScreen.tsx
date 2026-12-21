import React, { useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import FontAwesome from 'react-native-vector-icons/FontAwesome';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../hooks/useAuth';
import { FormField } from '../components/FormField';
import { ActionButton } from '../components/ActionButton';
import { AuthHero } from '../components/AuthHero';
import { ROUTES } from '../navigation/routes';
import { colors, sizes, spacing, ui } from '../theme';
import { fonts } from '../theme/typography';

export function LoginScreen({
  navigation,
}: {
  navigation: { navigate: (name: string) => void };
}) {
  const auth = useAuth();
  const [usingGoogle, setUsingGoogle] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const disabled = !auth.configured || auth.busy;
  function submit() {
    if (disabled) return;
    Keyboard.dismiss();
    setUsingGoogle(false);
    auth.login(email, password);
  }
  return (
    <SafeAreaView style={ui.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <AuthHero />
        <View style={styles.form}>
          <View style={[ui.between, styles.wrap]}>
            <Text accessibilityRole="header" style={[ui.title, styles.title]}>
              Đăng nhập
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xem giới thiệu"
              disabled={auth.busy}
              style={styles.intro}
              onPress={() => navigation.navigate(ROUTES.INTRO)}
            >
              <Feather name="info" size={16} color={colors.muted} />
              <Text style={ui.meta}>Giới thiệu</Text>
            </Pressable>
          </View>
          <FormField
            label="Email"
            style={styles.input}
            placeholder="you@example.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <View>
            <View>
              <FormField
                label="Mật khẩu"
                style={[styles.input, styles.password]}
                returnKeyType="done"
                onSubmitEditing={submit}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoComplete="current-password"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'
                }
                style={styles.eye}
                onPress={() => setShowPassword(value => !value)}
              >
                <Feather
                  name={showPassword ? 'eye-off' : 'eye'}
                  size={20}
                  color={colors.muted}
                />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="link"
              disabled={auth.busy}
              style={styles.forgot}
              onPress={() => navigation.navigate(ROUTES.RESET_PASSWORD)}
            >
              <Text style={styles.link}>Quên mật khẩu?</Text>
            </Pressable>
          </View>
          {auth.error ? (
            <View style={ui.errorBox}>
              <Text accessibilityRole="alert" style={ui.error}>
                {auth.error}
              </Text>
            </View>
          ) : null}
          <ActionButton
            title="Đăng nhập"
            loading={auth.busy && !usingGoogle}
            disabled={disabled}
            onPress={submit}
          />
          {Platform.OS === 'android' ? (
            <>
              <View style={styles.divider}>
                <View style={styles.line} />
                <Text style={ui.meta}>hoặc</Text>
                <View style={styles.line} />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đăng nhập bằng Google"
                accessibilityState={{
                  disabled,
                  busy: usingGoogle && auth.busy,
                }}
                style={({ pressed }) => [
                  styles.google,
                  (pressed || disabled) && ui.pressed,
                ]}
                disabled={disabled}
                onPress={() => {
                  Keyboard.dismiss();
                  setUsingGoogle(true);
                  auth.loginWithGoogle();
                }}
              >
                <FontAwesome name="google" size={19} color={colors.ink} />
                <Text style={styles.googleText}>
                  {auth.busy && usingGoogle
                    ? 'Đang kết nối…'
                    : 'Đăng nhập bằng Google'}
                </Text>
              </Pressable>
            </>
          ) : null}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Tạo tài khoản mới"
            style={styles.signup}
            disabled={auth.busy}
            onPress={() => navigation.navigate(ROUTES.REGISTER)}
          >
            <Text style={styles.prompt}>
              Chưa có tài khoản? <Text style={styles.link}>Đăng ký</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
  form: { paddingHorizontal: 24, paddingVertical: spacing.md, gap: spacing.sm },
  title: { fontSize: 26 },
  wrap: { flexWrap: 'wrap' },
  intro: { ...ui.row, gap: spacing.xs, minHeight: sizes.touch },
  input: { backgroundColor: colors.white },
  password: { paddingRight: sizes.control },
  eye: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: sizes.control,
    height: sizes.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: sizes.touch,
    justifyContent: 'center',
  },
  link: { color: colors.tealDark, fontFamily: fonts.bold, fontSize: 14 },
  google: {
    ...ui.row,
    justifyContent: 'center',
    minHeight: sizes.button,
    borderRadius: spacing.smallRadius,
    borderColor: colors.line,
    borderWidth: 1,
    backgroundColor: colors.white,
    padding: spacing.sm,
  },
  googleText: {
    ...ui.body,
    fontFamily: fonts.semibold,
    flexShrink: 1,
    textAlign: 'center',
  },
  signup: { minHeight: sizes.touch, justifyContent: 'center' },
  prompt: {
    ...ui.body,
    fontSize: 14,
    textAlign: 'center',
    color: colors.muted,
  },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center' },
});
