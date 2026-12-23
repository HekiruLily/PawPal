import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useAuth } from '../src/hooks/useAuth';
import { usePets } from '../src/hooks/usePets';
import { useServices } from '../src/hooks/useServices';
import * as petApi from '../src/api/petApi';
import * as serviceApi from '../src/api/serviceApi';
jest.mock('../src/api/petApi', () => ({ observePets: jest.fn() }));
jest.mock('../src/api/serviceApi', () => ({ observeServices: jest.fn() }));

const mockGoogleLogin = jest.fn();
const mockConfigure = jest.fn();
const mockSelect = jest.fn();
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    loginWithGoogle: mockGoogleLogin,
    googleWebClientId: 'web-client',
    error: '',
  }),
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: mockConfigure,
    hasPlayServices: jest.fn().mockResolvedValue(true),
    signIn: () => mockSelect(),
    signOut: jest.fn(),
  },
  statusCodes: { SIGN_IN_CANCELLED: 'cancelled' },
}));

test('Google sign-in ignores cancellation and only passes a valid token to Firebase', async () => {
  let auth: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return null;
  }
  let tree: TestRenderer.ReactTestRenderer;
  await act(() => {
    tree = TestRenderer.create(<Probe />);
  });
  mockSelect.mockResolvedValueOnce({ type: 'cancelled' });
  await act(async () => {
    await auth!.loginWithGoogle();
  });
  expect(auth!.error).toBe('');
  expect(auth!.busy).toBe(false);
  expect(mockGoogleLogin).not.toHaveBeenCalled();
  mockSelect.mockResolvedValueOnce({
    type: 'success',
    data: { idToken: null },
  });
  await act(async () => {
    await auth!.loginWithGoogle();
  });
  expect(auth!.error).toContain('Google');
  expect(mockGoogleLogin).not.toHaveBeenCalled();
  mockSelect.mockResolvedValueOnce({
    type: 'success',
    data: { idToken: 'demo' },
  });
  await act(async () => {
    await auth!.loginWithGoogle();
  });
  expect(mockConfigure).toHaveBeenCalledTimes(1);
  expect(mockSelect).toHaveBeenCalledTimes(3);
  expect(mockGoogleLogin).toHaveBeenCalledWith('demo');
  expect(auth!.error).toBe('');
  await act(() => tree!.unmount());
});

test('pet listener is removed on account change and unmount', async () => {
  const stop = jest.fn();
  (petApi.observePets as jest.Mock).mockReturnValue(stop);
  function Probe({ uid }: { uid: string }) {
    usePets(uid);
    return null;
  }
  let tree: TestRenderer.ReactTestRenderer;
  await act(() => {
    tree = TestRenderer.create(<Probe uid="alice" />);
  });
  await act(() => tree!.update(<Probe uid="bob" />));
  expect(stop).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
  expect(stop).toHaveBeenCalledTimes(2);
});
test('customer sees active services and search matches Vietnamese without accents', async () => {
  let value: ReturnType<typeof useServices>;
  const stop = jest.fn();
  (serviceApi.observeServices as jest.Mock).mockImplementation(next => {
    next([
      {
        id: 's1',
        name: 'Cắt tỉa',
        category: 'Làm đẹp',
        description: '',
        active: true,
      },
      {
        id: 's2',
        name: 'Tắm',
        category: 'Tắm',
        description: '',
        active: false,
      },
    ]);
    return stop;
  });
  function Probe() {
    value = useServices();
    return null;
  }
  let tree: TestRenderer.ReactTestRenderer;
  await act(() => {
    tree = TestRenderer.create(<Probe />);
  });
  expect(value!.items.map(item => item.id)).toEqual(['s1']);
  await act(() => value!.setQuery('cat tia'));
  expect(value!.items.map(item => item.id)).toEqual(['s1']);
  await act(() => value!.setQuery('tam'));
  expect(value!.items).toEqual([]);
  await act(() => tree!.unmount());
  expect(stop).toHaveBeenCalledTimes(1);
});
