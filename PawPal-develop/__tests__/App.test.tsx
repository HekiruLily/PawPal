/**
 * @format
 */

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { LoginScreen } from '../src/screens/LoginScreen';
import { OnboardingContent } from '../src/screens/OnboardingScreen';
import { STORAGE_KEYS } from '../src/storage/keys';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('react-native-vector-icons/FontAwesome', () => 'FontAwesome');
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(),
}));
jest.mock('../src/api/authApi', () => ({
  configureAuthStorage: jest.fn(),
  isFirebaseConfigured: () => false,
  observeAuth: () => {
    throw new Error(
      'Kết nối tài khoản chưa được cấu hình. Xem FIREBASE_SETUP.md.',
    );
  },
}));
jest.mock('../src/api/petApi', () => ({}));
jest.mock('../src/api/serviceApi', () => ({}));
jest.mock('../src/api/profileApi', () => ({}));
jest.mock('../src/services/firebaseService', () => ({
  getFirebase: jest.fn(() => {
    throw new Error('Firebase is not configured');
  }),
}));

let tree: ReactTestRenderer.ReactTestRenderer;

async function render() {
  await act(() => {
    tree = ReactTestRenderer.create(<App />);
  });
}

async function press(label: string) {
  const button = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(() => button.props.onPress());
}

afterEach(async () => {
  await act(() => tree.unmount());
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

test('shows the setup message without credentials or a network request', async () => {
  await AsyncStorage.setItem(STORAGE_KEYS.INTRO_SEEN, '1');
  await render();
  expect(JSON.stringify(tree.toJSON())).toContain('FIREBASE_SETUP.md');
});

test.each(['Bỏ qua', 'Bắt đầu'])(
  'first launch opens the intro and persists completion with %s',
  async action => {
    await render();
    expect(tree.root.findAllByType(LoginScreen)).toHaveLength(0);
    expect(
      tree.root.findAllByProps({ accessibilityLabel: 'Trang 1 trên 3' }),
    ).not.toHaveLength(0);

    if (action === 'Bắt đầu') {
      await press('Tiếp tục');
      await press('Tiếp tục');
      expect(
        tree.root.findAllByProps({ accessibilityLabel: 'Trang 3 trên 3' }),
      ).not.toHaveLength(0);
    }
    await press(action);

    expect(await AsyncStorage.getItem(STORAGE_KEYS.INTRO_SEEN)).toBe('1');
    expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(0);
    expect(tree.root.findAllByType(LoginScreen)).toHaveLength(1);

    await act(() => tree.unmount());
    await render();
    expect(tree.root.findAllByType(LoginScreen)).toHaveLength(1);
    expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(0);
  },
);

test('login can replay the intro and return without writing the flag', async () => {
  await AsyncStorage.setItem(STORAGE_KEYS.INTRO_SEEN, '1');
  jest.mocked(AsyncStorage.setItem).mockClear();
  await render();
  await press('Xem giới thiệu');
  expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(1);
  await press('Bỏ qua');
  expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(0);
  expect(tree.root.findAllByType(LoginScreen)).toHaveLength(1);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

test('a storage read failure leaves login available', async () => {
  jest
    .mocked(AsyncStorage.getItem)
    .mockRejectedValueOnce(new Error('read failed'));
  await render();
  expect(tree.root.findAllByType(LoginScreen)).toHaveLength(1);
  expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(0);
});

test('startup waits for local storage before mounting a guest screen', async () => {
  let finishRead: (value: string | null) => void;
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishRead = resolve;
      }),
  );
  await render();
  expect(tree.root.findAllByType(LoginScreen)).toHaveLength(0);
  expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(0);
  await act(() => finishRead(null));
  expect(tree.root.findAllByType(OnboardingContent)).toHaveLength(1);
});

test('a slow write blocks duplicate completion and a storage error still lets the user continue', async () => {
  let failWrite: (error: Error) => void;
  jest.mocked(AsyncStorage.setItem).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        failWrite = reject;
      }),
  );
  await render();
  await act(() => {
    const { onFinish } = tree.root.findByType(OnboardingContent).props;
    onFinish();
    onFinish();
  });
  expect(tree.root.findByType(OnboardingContent).props.finishing).toBe(true);
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  await act(() => failWrite(new Error('write failed')));
  expect(tree.root.findAllByType(LoginScreen)).toHaveLength(1);
  expect(await AsyncStorage.getItem(STORAGE_KEYS.INTRO_SEEN)).toBeNull();
});
