import React from 'react';
import { Share, Text } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { backendRequest, backendRequestText } from '../src/api/backendSession';
import type { ReportSummary } from '../src/api/managerApi';
import { ActionButton } from '../src/components/ActionButton';
import { BottomSheetModal } from '../src/components/BottomSheetModal';
import type { RootScreenProps } from '../src/navigation/types';
import { ReportsScreen } from '../src/screens/ReportsScreen';
import * as appointments from '../src/utils/appointments';
import { formatCurrency } from '../src/utils/currency';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(callback, [callback]),
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'manager', role: 'manager' } }),
}));
jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({ showError: jest.fn() }),
}));
jest.mock('../src/api/backendSession', () => ({
  backendRequest: jest.fn(),
  backendRequestText: jest.fn(),
}));
jest.mock('../src/components/BottomSheetModal', () => ({
  BottomSheetModal: ({
    visible,
    children,
  }: React.PropsWithChildren<{ visible: boolean }>) =>
    visible ? children : null,
}));

const navigation = {
  goBack: jest.fn(),
} as unknown as RootScreenProps<'Reports'>['navigation'];
const summary: ReportSummary = {
  totalAppointments: 5,
  uniqueCustomerCount: 2,
  revenue: 480000,
  statusCounts: { completed: 3, cancelled: 1 },
  serviceCounts: { Tắm: 3, 'Cắt móng': 2 },
  daily: [
    { date: '2026-12-10', appointments: 1, revenue: 230000 },
    { date: '2026-12-12', appointments: 3, revenue: 250000 },
  ],
};

test('report applies a valid calendar range to the summary and CSV and renders daily revenue and service share', async () => {
  jest.spyOn(appointments, 'storeDate').mockReturnValue('2026-12-23');
  jest.mocked(backendRequest).mockResolvedValue(summary);
  jest
    .mocked(backendRequestText)
    .mockResolvedValue('Mã lịch,Ngày\r\nPP-1,2026-12-10');
  const share = jest.spyOn(Share, 'share').mockResolvedValue({
    action: Share.sharedAction,
    activityType: '',
  });
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <ReportsScreen
        navigation={navigation}
        route={{ key: 'reports', name: 'Reports' }}
      />,
    );
  });
  const action = (title: string) =>
    tree.root
      .findAllByType(ActionButton)
      .find(button => button.props.title === title)!;
  const press = async (label: string) => {
    const [button] = tree.root.findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    );
    expect(button?.props.accessibilityLabel).toBe(label);
    await act(async () => {
      button!.props.onPress();
    });
  };
  const hasText = (text: string) =>
    tree.root
      .findAllByType(Text)
      .some(
        node => React.Children.toArray(node.props.children).join('') === text,
      );

  expect(backendRequest).toHaveBeenLastCalledWith(
    '/maintain/api/reports?period=7&summary=true',
    {},
    true,
  );
  expect(backendRequestText).not.toHaveBeenCalled();
  await press('Tùy chọn');
  expect(action('Áp dụng').props.disabled).toBe(true);
  await press('Tháng sau');
  expect(hasText('Tháng 1/2027')).toBe(true);
  await press('Tháng trước');
  await press('Ngày 12/12/2026');
  await press('Ngày 10/12/2026');
  expect(action('Áp dụng').props.disabled).toBe(true);
  expect(hasText('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.')).toBe(true);
  expect(backendRequest).toHaveBeenCalledTimes(1);

  await act(async () => tree.root.findByType(BottomSheetModal).props.onClose());
  expect(backendRequest).toHaveBeenCalledTimes(1);
  await press('Tùy chọn');
  await press('Ngày 10/12/2026');
  await press('Ngày 12/12/2026');
  expect(action('Áp dụng').props.disabled).toBe(false);
  await act(async () => action('Áp dụng').props.onPress());
  expect(backendRequest).toHaveBeenLastCalledWith(
    '/maintain/api/reports?from=2026-12-10&to=2026-12-12&summary=true',
    {},
    true,
  );
  expect(hasText('10/12/2026 – 12/12/2026')).toBe(true);
  expect(hasText('Khách đã sử dụng dịch vụ')).toBe(true);
  expect(
    tree.root.findAllByProps({
      accessibilityLabel: `11/12/2026, ${formatCurrency(0)}`,
    }).length,
  ).toBeGreaterThan(0);
  expect(hasText('3 lượt · 60%')).toBe(true);
  expect(hasText('2 lượt · 40%')).toBe(true);

  await act(async () => action('Xem dữ liệu CSV').props.onPress());
  expect(hasText('Mã lịch,Ngày\r\nPP-1,2026-12-10')).toBe(true);
  await act(async () => action('Chia sẻ CSV').props.onPress());
  expect(backendRequestText).toHaveBeenCalledTimes(2);
  expect(backendRequestText).toHaveBeenLastCalledWith(
    '/maintain/api/reports.csv?from=2026-12-10&to=2026-12-12',
  );
  expect(share).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Mã lịch,Ngày\r\nPP-1,2026-12-10',
    }),
  );
  await press('30 ngày');
  expect(backendRequest).toHaveBeenLastCalledWith(
    '/maintain/api/reports?period=30&summary=true',
    {},
    true,
  );
  expect(hasText('Mã lịch,Ngày\r\nPP-1,2026-12-10')).toBe(false);
  await act(() => tree.unmount());
  jest.restoreAllMocks();
});
