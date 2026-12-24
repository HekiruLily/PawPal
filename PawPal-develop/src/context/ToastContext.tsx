import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, ui } from '../theme';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );
  const showToast = useCallback(
    (message: string, type: 'success' | 'error' = 'error') => {
      if (timer.current) {
        clearTimeout(timer.current);
      }

      setToast({ message, type });
      timer.current = setTimeout(() => setToast(null), 3200);
    },
    [],
  );
  const value = useMemo(
    () => ({
      busy,
      showError: (message: string) => showToast(message, 'error'),
      showSuccess: (message: string) => showToast(message, 'success'),
      setBusy,
    }),
    [busy, showToast],
  );
  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <View
          pointerEvents="none"
          style={[
            styles.toast,
            toast.type === 'success' ? styles.success : styles.error,
          ]}
        >
          <Text style={styles.toastText}>
            {toast.type === 'success' ? '✓  ' : '!  '}
            {toast.message}
          </Text>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    bottom: 87,
    paddingVertical: 12,
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  success: { backgroundColor: colors.button },
  error: { backgroundColor: colors.danger },
  toastText: { ...ui.body, color: colors.on, fontWeight: '700' },
});
