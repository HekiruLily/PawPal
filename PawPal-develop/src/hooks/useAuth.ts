import { useEffect, useRef, useState } from 'react';
import { useAuth as useAuthContext } from '../context/AuthContext';
import { errorMessage } from '../utils/errors';

// Reuse only SDK configuration, never a selected account or token.
let configuredClient: string | undefined;
async function selectGoogleAccount(webClientId: string) {
  const {
    GoogleSignin,
    statusCodes,
  }: typeof import('@react-native-google-signin/google-signin') = require('@react-native-google-signin/google-signin');
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    if (configuredClient !== webClientId)
      GoogleSignin.configure({ webClientId });
    const result = await GoogleSignin.signIn();
    configuredClient = webClientId;
    if (result.type === 'cancelled') return null;
    // Keep the Firebase session only, so users can switch accounts next time.
    await GoogleSignin.signOut();
    if (result.data.idToken) return result.data.idToken;
  } catch (reason) {
    configuredClient = undefined;
    const code = (reason as { code?: string })?.code;
    if (code === statusCodes.SIGN_IN_CANCELLED) return null;
    if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error('Vui lòng cài đặt hoặc cập nhật Google Play Services.');
    }
    if (code === '10' || code === 'DEVELOPER_ERROR') {
      throw new Error('Cần kiểm tra SHA-1 và cấu hình Google của ứng dụng.');
    }
  }
  throw new Error('Không thể đăng nhập Google. Kiểm tra mạng rồi thử lại.');
}

export function useAuth() {
  const auth = useAuthContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = useRef(true);
  const performing = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function perform(task: () => Promise<unknown>) {
    if (performing.current) {
      return false;
    }
    performing.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
      return true;
    } catch (reason) {
      if (live.current) {
        setError(errorMessage(reason));
      }
      return false;
    } finally {
      performing.current = false;
      if (live.current) {
        setBusy(false);
      }
    }
  }
  return {
    ...auth,
    busy,
    error: error || auth.error,
    login: (email: string, password: string) =>
      perform(async () => {
        if (!/^\S+@\S+\.\S+$/.test(email.trim()) || !password) {
          throw new Error('Nhập email hợp lệ và mật khẩu.');
        }
        await auth.login(email, password);
      }),
    loginWithGoogle: () =>
      perform(async () => {
        const token = await selectGoogleAccount(auth.googleWebClientId);
        if (token && live.current) await auth.loginWithGoogle(token);
      }),
    register: (
      name: string,
      email: string,
      password: string,
      confirm: string,
    ) =>
      perform(async () => {
        if (!name.trim() || name.trim().length > 60) {
          throw new Error('Họ tên từ 1 đến 60 ký tự.');
        }
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
          throw new Error('Nhập email hợp lệ.');
        }
        if (password.length < 6 || password !== confirm) {
          throw new Error('Mật khẩu từ 6 ký tự và phải khớp phần xác nhận.');
        }
        await auth.register(name, email, password);
      }),
    resetPassword: (email: string) =>
      perform(async () => {
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
          throw new Error('Nhập email hợp lệ.');
        }
        await auth.resetPassword(email);
      }),
    logout: () => perform(auth.logout),
  };
}
