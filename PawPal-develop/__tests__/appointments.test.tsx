import React from 'react';
import { FlatList, Switch, Text, TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useCustomerHome,
  useAppointmentPreview,
  useAppointments,
} from '../src/hooks/useAppointments';
import { AppointmentListScreen } from '../src/screens/AppointmentListScreen';
import { ManageAppointmentsScreen } from '../src/screens/ManageAppointmentsScreen';
import { GroomerScheduleScreen } from '../src/screens/GroomerScheduleScreen';
import { ActionButton } from '../src/components/ActionButton';
import { AppointmentDateFilter } from '../src/components/AppointmentDateFilter';
import { BookingDatePicker } from '../src/components/BookingDatePicker';
import { BookingTimeSlots } from '../src/components/BookingTimeSlots';
import { FormField } from '../src/components/FormField';
import { RescheduleAppointmentSheet } from '../src/components/RescheduleAppointmentSheet';
import { groomerApi } from '../src/api/groomerApi';
import { storeDate } from '../src/utils/appointments';
import {
  appointmentApi,
  Appointment,
  AppointmentFilters,
  Slot,
} from '../src/api/appointmentApi';
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(callback, [callback]),
}));
let mockUid = 'alice';
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: mockUid } }),
}));
jest.mock('../src/api/appointmentApi', () => ({
  appointmentApi: {
    home: jest.fn(),
    list: jest.fn(),
    status: jest.fn(),
    cancel: jest.fn(),
    managerCapabilities: jest.fn(),
    managerDetail: jest.fn(),
    rescheduleSlots: jest.fn(),
    reschedule: jest.fn(),
  },
}));
jest.mock('../src/api/groomerApi', () => ({
  groomerApi: { list: jest.fn() },
}));
const row = (aid: number) => ({ aid } as Appointment);
let value: ReturnType<typeof useAppointments>;
function Probe({ view = 'upcoming', ...filters }: AppointmentFilters) {
  value = useAppointments(false, { view, size: 2, ...filters });
  return null;
}
beforeEach(() => {
  mockUid = 'alice';
  jest.resetAllMocks();
});

test('manager combines filters, can select paused staff, and resets from the Today shortcut', async () => {
  jest.useFakeTimers();
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    (appointmentApi.list as jest.Mock).mockResolvedValue([]);
    (appointmentApi.managerCapabilities as jest.Mock).mockResolvedValue({ managerRescheduleEnabled: false });
    (groomerApi.list as jest.Mock).mockResolvedValue([
      { gid: 3, name: 'Linh', acceptingAppointments: true },
      { gid: 7, name: 'Linh', acceptingAppointments: false },
    ]);
    const render = (params?: { pending: boolean; today: boolean; request: number }) => (
      <SafeAreaProvider>
        <ManageAppointmentsScreen
          navigation={{ navigate: jest.fn() } as any}
          route={{ name: 'Appointments', key: 'appointments', params }}
        />
      </SafeAreaProvider>
    );
    await act(async () => { tree = Renderer.create(render()); });
    const root = tree!.root;
    await act(async () => {
      root.findByType(TextInput).props.onChangeText('  Bông  ');
      root.findByType(FormField).props.onChangeText('Đã xác nhận');
      root.findByType(AppointmentDateFilter).props.onChange('2026-01-03');
    });
    await act(async () => { jest.advanceTimersByTime(300); });
    await act(async () => {
      root.findAllByType(ActionButton).find(button => button.props.title === 'Tất cả nhân viên')!.props.onPress();
    });
    await act(async () => {
      root.findAllByType(ActionButton).find(button => button.props.title === 'Linh · #7')!.props.onPress();
    });
    expect(appointmentApi.list).toHaveBeenLastCalledWith(true, expect.objectContaining({
      view: 'all', date: '2026-01-03', groomerId: 7, status: 'confirmed', q: 'Bông', page: 0,
    }));
    await act(async () => { root.findByType(Switch).props.onValueChange(true); });
    expect(appointmentApi.list).toHaveBeenLastCalledWith(true, expect.objectContaining({
      view: 'today', date: undefined, groomerId: 7, status: 'confirmed',
    }));
    await act(async () => { root.findByType(AppointmentDateFilter).props.onChange('2026-01-04'); });
    expect(root.findByType(Switch).props.value).toBe(false);
    await act(async () => { tree!.update(render({ pending: false, today: true, request: 1 })); });
    expect(appointmentApi.list).toHaveBeenLastCalledWith(true, expect.objectContaining({
      view: 'today', date: undefined, groomerId: undefined, status: undefined, q: '', page: 0,
    }));
  } finally {
    if (tree) await act(async () => tree!.unmount());
    jest.useRealTimers();
  }
});

test('reschedule drops late slots, reloads the latest version after a conflict, and saves a new choice', async () => {
  const today = Date.now();
  const initialDay = storeDate(new Date(today + 2 * 86400000));
  const newDay = storeDate(new Date(today + 3 * 86400000));
  const item = { ...row(1), version: 4, status: 'confirmed', startTime: `${initialDay}T10:00:00+07:00`, groomerName: 'Linh' } as Appointment;
  const refreshed = { ...item, version: 5 };
  const latest = { ...item, version: 6 };
  const lateSlot = { startTime: `${initialDay}T11:00:00+07:00`, groomerId: 7 };
  const firstSlot = { startTime: `${newDay}T09:30:00+07:00`, groomerId: 7 };
  const freshSlot = { startTime: `${newDay}T10:30:00+07:00`, groomerId: 7 };
  const saved = { ...item, version: 7, startTime: freshSlot.startTime };
  const stale = Object.assign(new Error('Lịch vừa đổi'), { status: 409 });
  let finishOld!: (slots: Slot[]) => void;
  (appointmentApi.rescheduleSlots as jest.Mock)
    .mockImplementationOnce(() => new Promise<Slot[]>(resolve => { finishOld = resolve; }))
    .mockRejectedValueOnce(stale)
    .mockResolvedValueOnce([firstSlot])
    .mockResolvedValueOnce([freshSlot]);
  (appointmentApi.managerDetail as jest.Mock)
    .mockResolvedValueOnce(refreshed)
    .mockResolvedValueOnce(latest);
  (appointmentApi.reschedule as jest.Mock)
    .mockRejectedValueOnce(stale)
    .mockResolvedValueOnce(saved);
  const onSaved = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <SafeAreaProvider>
        <RescheduleAppointmentSheet item={item} onClose={jest.fn()} onSaved={onSaved} onUnavailable={jest.fn()} />
      </SafeAreaProvider>,
    );
  });
  const confirm = () => tree.root.findAllByType(ActionButton).find(button => button.props.title === 'Xác nhận dời lịch')!;
  try {
    await act(async () => { tree.root.findByType(BookingDatePicker).props.onChange(newDay); });
    await act(async () => { finishOld([lateSlot]); });
    expect(appointmentApi.rescheduleSlots).toHaveBeenLastCalledWith(refreshed, newDay);
    expect(tree.root.findByType(BookingTimeSlots).props.slots).toEqual([firstSlot]);
    await act(async () => { tree.root.findByType(BookingTimeSlots).props.onSelect(firstSlot); });
    await act(async () => { await confirm().props.onPress(); });
    expect(appointmentApi.reschedule).toHaveBeenCalledWith(refreshed, firstSlot.startTime);
    expect(appointmentApi.managerDetail).toHaveBeenCalledWith(item.aid);
    expect(appointmentApi.managerDetail).toHaveBeenCalledTimes(2);
    expect(appointmentApi.rescheduleSlots).toHaveBeenLastCalledWith(latest, newDay);
    expect(confirm().props.disabled).toBe(true);
    await act(async () => { tree.root.findByType(BookingTimeSlots).props.onSelect(freshSlot); });
    await act(async () => { await confirm().props.onPress(); });
    expect(appointmentApi.reschedule).toHaveBeenLastCalledWith(latest, freshSlot.startTime);
    expect(onSaved).toHaveBeenCalledWith(saved);
  } finally {
    await act(async () => tree.unmount());
  }
});
test('changing the search and day discards a late page and refreshes the current filters after cancellation', async () => {
  let finishPage: (rows: Appointment[]) => void;
  let finishCancel: () => void;
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishPage = resolve;
        }),
    )
    .mockResolvedValueOnce([row(3)])
    .mockResolvedValueOnce([]);
  (appointmentApi.cancel as jest.Mock).mockImplementationOnce(
    () =>
      new Promise<void>(resolve => {
        finishCancel = resolve;
      }),
  );
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe q="bo" date="2027-01-01" />);
  });
  await act(() => {
    value.loadMore();
    value.cancel(row(1));
  });
  expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
    q: 'bo',
    date: '2027-01-01',
    view: 'upcoming',
    size: 2,
    page: 1,
  });
  await act(async () => tree!.update(<Probe q="tam" date="2027-02-01" />));
  await act(async () => finishPage([row(99)]));
  expect(value.items).toEqual([row(3)]);
  await act(async () => finishCancel());
  expect(appointmentApi.list).toHaveBeenCalledTimes(4);
  expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
    q: 'tam',
    date: '2027-02-01',
    view: 'upcoming',
    size: 2,
    page: 0,
  });
  expect(value.items).toEqual([]);
  await act(() => tree!.unmount());
});
test('pages append without duplicates, retry failed pages, and refresh starts from page zero', async () => {
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([row(2), row(3)])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([row(4)]);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
    view: 'upcoming',
    page: 0,
    size: 2,
  });
  await act(async () => {
    await value.loadMore();
  });
  expect(value.items.map(a => a.aid)).toEqual([1, 2]);
  expect(value.moreError).toBe('offline');
  await act(async () => {
    await Promise.all([value.loadMore(), value.loadMore()]);
  });
  expect(appointmentApi.list).toHaveBeenCalledTimes(3);
  expect(value.items.map(a => a.aid)).toEqual([1, 2, 3]);
  await act(async () => {
    await value.loadMore();
  });
  expect(value.hasMore).toBe(false);
  await act(async () => {
    await value.reload();
  });
  expect(value.items.map(a => a.aid)).toEqual([4]);
  expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
    view: 'upcoming',
    page: 0,
    size: 2,
  });
  await act(() => tree!.unmount());
});
test('filter changes and account switches discard old pages and cancel loads after unmount', async () => {
  let resolveOld: (rows: Appointment[]) => void;
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce([row(3)])
    .mockResolvedValueOnce([row(4)]);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  await act(() => {
    value.loadMore();
  });
  await act(async () => tree!.update(<Probe view="history" />));
  await act(async () => resolveOld!([row(99)]));
  expect(value.items.map(a => a.aid)).toEqual([3]);
  mockUid = 'bob';
  await act(async () => tree!.update(<Probe view="history" />));
  expect(value.items.map(a => a.aid)).toEqual([4]);
  await act(() => tree!.unmount());
  const count = (appointmentApi.list as jest.Mock).mock.calls.length;
  await act(async () => {
    await value.reload();
  });
  expect(appointmentApi.list).toHaveBeenCalledTimes(count);
});

test('groomer schedule retries the failed page and refreshes with the same staff ID', async () => {
  const appointment: Appointment = {
    aid: 1,
    version: 0,
    status: 'pending',
    petName: 'Bơ',
    startTime: '2026-12-23T18:30:00Z',
    finishTime: null,
    durationMinutes: 60,
    totalPrice: 180000,
  };
  const firstPage = Array.from({ length: 10 }, (_, index) => ({
    ...appointment, aid: index + 1,
  }));
  const last = { ...appointment, aid: 11, petName: 'Miu' };
  const list = jest.mocked(appointmentApi.list);
  list.mockRejectedValueOnce(new Error('Mất kết nối'))
    .mockResolvedValueOnce(firstPage)
    .mockRejectedValueOnce(new Error('Mất kết nối'))
    .mockResolvedValueOnce([last])
    .mockResolvedValueOnce([]);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <SafeAreaProvider>
        <GroomerScheduleScreen
          navigation={{ goBack: jest.fn() } as any}
          route={{
            name: 'GroomerSchedule', key: 'schedule',
            params: { groomerId: 7, groomerName: 'Linh' },
          }}
        />
      </SafeAreaProvider>,
    );
  });
  const pressButton = async (title: string) => {
    const button = tree.root.findAllByType(ActionButton).find(node => node.props.title === title);
    expect(button).toBeDefined();
    await act(async () => button!.props.onPress());
  };
  const filters = { view: 'upcoming', groomerId: 7, size: 10 };
  const rows = () => tree.root.findByType(FlatList).props.data;
  try {
    expect(rows()).toEqual([]);
    await pressButton('Thử lại');
    expect(list).toHaveBeenLastCalledWith(true, { ...filters, page: 0 });
    expect(rows()).toEqual(firstPage);
    expect(tree.root.findAllByType(Text).map(node => node.props.children)).toContain('24/12/2026 · 01:30');
    await pressButton('Tải thêm');
    expect(list).toHaveBeenLastCalledWith(true, { ...filters, page: 1 });
    expect(rows()).toEqual(firstPage);
    await pressButton('Thử lại');
    expect(list).toHaveBeenLastCalledWith(true, { ...filters, page: 1 });
    expect(rows()).toEqual([...firstPage, last]);
    await act(async () => tree.root.findByType(FlatList).props.onRefresh());
    expect(list).toHaveBeenLastCalledWith(true, { ...filters, page: 0 });
    expect(rows()).toEqual([]);
  } finally {
    await act(async () => tree.unmount());
  }
});

test('AppointmentListScreen debounces search, navigates past/future months, preserves filters on tab switch, and resets filters', async () => {
  jest.useFakeTimers();
  try {
    (appointmentApi.list as jest.Mock).mockResolvedValue([]);
    let tree: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <SafeAreaProvider>
          <AppointmentListScreen
            navigation={{ navigate: jest.fn() } as any}
            route={
              {
                key: 'appointments',
                name: 'Appointments',
                params: undefined,
              } as any
            }
          />
        </SafeAreaProvider>,
      );
    });
    const pressByLabel = async (label: string) => {
      const btn = tree!.root.findAll(
        node =>
          node.props.accessibilityLabel === label &&
          typeof node.props.onPress === 'function',
      )[0];
      expect(btn).toBeDefined();
      await act(async () => {
        btn.props.onPress();
      });
    };
    const allTexts = () =>
      tree!.root
        .findAllByType(Text)
        .map(node =>
          Array.isArray(node.props.children)
            ? node.props.children.join('')
            : String(node.props.children ?? ''),
        );

    expect(allTexts()).toContain('Chưa có lịch hẹn');

    // Search debounce trims spaces and waits 350ms.
    const input = tree!.root.findByType(TextInput);
    await act(async () => {
      input.props.onChangeText('  Bông  ');
    });
    expect(appointmentApi.list).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(350);
    });
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'upcoming',
      status: undefined,
      size: 10,
      page: 0,
      q: 'Bông',
      date: undefined,
    });
    expect(allTexts()).toContain('Không tìm thấy lịch hẹn phù hợp');

    // Open calendar, move across months, select a date, verify dd/MM/yyyy display and YYYY-MM-DD API param.
    await pressByLabel('Chọn ngày');
    const monthHeader = () =>
      tree!.root.findAll(
        node =>
          node.type === Text &&
          typeof node.props.children === 'string' &&
          node.props.children.startsWith('Tháng '),
      )[0].props.children as string;
    const initialMonth = monthHeader();
    await pressByLabel('Tháng trước');
    const prevMonth = monthHeader();
    expect(prevMonth).not.toBe(initialMonth);
    const [, m, y] = prevMonth.match(/^Tháng (\d+)\/(\d+)$/)!;
    const mm = String(m).padStart(2, '0');
    await pressByLabel(`Ngày 15/${mm}/${y}`);
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'upcoming',
      status: undefined,
      size: 10,
      page: 0,
      q: 'Bông',
      date: `${y}-${mm}-15`,
    });
    expect(allTexts()).toContain(`15/${mm}/${y}`);

    // Reopen calendar and close without picking -> preserves selected date.
    await pressByLabel(`Đổi ngày, 15/${mm}/${y}`);
    await pressByLabel('Tháng sau');
    await pressByLabel('Đóng');
    expect(allTexts()).toContain(`15/${mm}/${y}`);

    // Apply status filter, then switch to Lịch sử -> keeps q & date, resets status to Tất cả.
    await pressByLabel('Đã xác nhận');
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'upcoming',
      status: 'confirmed',
      size: 10,
      page: 0,
      q: 'Bông',
      date: `${y}-${mm}-15`,
    });
    await pressByLabel('Lịch sử');
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'history',
      status: undefined,
      size: 10,
      page: 0,
      q: 'Bông',
      date: `${y}-${mm}-15`,
    });

    // Clear only date keeps keyword.
    await pressByLabel('Bỏ lọc ngày');
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'history',
      status: undefined,
      size: 10,
      page: 0,
      q: 'Bông',
      date: undefined,
    });

    // Clear keyword via clear button resets immediately without waiting for timer.
    await pressByLabel('Xóa từ khóa');
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'history',
      status: undefined,
      size: 10,
      page: 0,
      q: undefined,
      date: undefined,
    });
    expect(allTexts()).toContain('Chưa có lịch hẹn');

    // Empty filtered state "Xóa bộ lọc" resets status, search, and date together.
    await pressByLabel('Hoàn thành');
    await pressByLabel('Xóa bộ lọc');
    expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
      view: 'history',
      status: undefined,
      size: 10,
      page: 0,
      q: undefined,
      date: undefined,
    });

    await act(async () => tree!.unmount());
  } finally {
    jest.useRealTimers();
  }
});

test('only locks the submitting row and merges server responses in either order', async () => {
  let finish: (item: Appointment) => void;
  (appointmentApi.list as jest.Mock).mockResolvedValueOnce([row(1), row(2)]);
  (appointmentApi.status as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...row(2), status: 'confirmed', version: 4 });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  await act(() => {
    value.status(row(1), 'confirmed');
  });
  expect(value.isBusy(1)).toBe(true);
  expect(value.isBusy(2)).toBe(false);
  await act(async () => {
    expect(await value.status(row(1), 'confirmed')).toBe(false);
    expect(await value.status(row(2), 'confirmed')).toBe(true);
  });
  expect(appointmentApi.status).toHaveBeenCalledTimes(2);
  expect(appointmentApi.status).toHaveBeenCalledWith(
    row(1),
    'confirmed',
    undefined,
    undefined,
  );
  await act(async () =>
    finish!({ ...row(1), status: 'confirmed', version: 6 }),
  );
  expect(value.items.map(item => item.version)).toEqual([6, 4]);
  expect(value.busy).toBe(false);
  expect(appointmentApi.list).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
});
test('cancellation removes the row before the page refill and a conflict reloads server state', async () => {
  let refill: (items: Appointment[]) => void;
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          refill = resolve;
        }),
    )
    .mockResolvedValueOnce([row(3)]);
  (appointmentApi.cancel as jest.Mock)
    .mockResolvedValueOnce({ ...row(1), status: 'cancelled' })
    .mockRejectedValueOnce(
      Object.assign(new Error('conflict'), { status: 409 }),
    );
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  await act(async () => {
    expect(await value.cancel(row(1))).toBe(true);
  });
  expect(value.loading).toBe(false);
  expect(value.items).toEqual([row(2)]);
  await act(async () => refill!([row(2), row(3)]));
  await act(async () => {
    expect(await value.cancel(row(2))).toBe(false);
  });
  expect(value.items).toEqual([row(3)]);
  expect(value.actionError).toBeTruthy();
  await act(() => tree!.unmount());
});

test('manager stops paging at the filtered total even for a full last page', async () => {
  function Manager() {
    value = useAppointments(true, { view: 'all', size: 1, includeTotal: true });
    return null;
  }
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce({ items: [row(1)], total: 2 })
    .mockResolvedValueOnce({ items: [row(2)], total: 2 })
    .mockResolvedValueOnce({ items: [], total: 0 });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Manager />);
  });
  expect(value.total).toBe(2);
  expect(value.hasMore).toBe(true);
  await act(async () => { await value.loadMore(); });
  expect(value.items).toEqual([row(1), row(2)]);
  expect(value.hasMore).toBe(false);
  await act(async () => { await value.reload(); });
  expect(value.total).toBe(0);
  expect(value.items).toEqual([]);
  await act(() => tree!.unmount());
});

test('manager confirmation removes a pending row without reloading a complete page', async () => {
  function Manager() {
    value = useAppointments(true, { view: 'all', status: 'pending', size: 10 });
    return null;
  }
  (appointmentApi.list as jest.Mock).mockResolvedValueOnce([row(1), row(2)]);
  (appointmentApi.status as jest.Mock).mockResolvedValueOnce({
    ...row(1),
    status: 'confirmed',
  });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Manager />);
  });
  await act(async () => {
    expect(await value.status(row(1), 'confirmed')).toBe(true);
  });
  expect(value.items).toEqual([row(2)]);
  expect(appointmentApi.list).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
});

test('home and manager previews request only their own first page', async () => {
  let preview: ReturnType<typeof useAppointmentPreview>;
  function Preview({ manager = false }) {
    preview = useAppointmentPreview(manager);
    return null;
  }
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1)])
    .mockResolvedValueOnce([row(2)]);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Preview />);
  });
  expect(appointmentApi.list).toHaveBeenCalledWith(false, {
    view: 'upcoming',
    page: 0,
    size: 1,
  });
  expect(preview!.items[0].aid).toBe(1);
  await act(async () => tree!.update(<Preview manager />));
  expect(appointmentApi.list).toHaveBeenCalledWith(true, {
    view: 'agenda',
    page: 0,
    size: 10,
  });
  expect(preview!.items[0].aid).toBe(2);
  await act(() => tree!.unmount());
});

test('home uses one snapshot, clears it on account switch and retries', async () => {
  let home: ReturnType<typeof useCustomerHome>;
  function Home() {
    home = useCustomerHome();
    return null;
  }
  const first = {
    store: { name: 'PawPal' },
    team: [{ gid: 3 }],
    unreadCount: 22,
    appointments: [row(1)],
  };
  const second = { ...first, unreadCount: 0, appointments: [] };
  (appointmentApi.home as jest.Mock)
    .mockResolvedValueOnce(first)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(second);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Home />);
  });
  expect(home!.data).toEqual(first);
  expect(appointmentApi.home).toHaveBeenCalledTimes(1);
  expect(appointmentApi.list).not.toHaveBeenCalled();
  mockUid = 'bob';
  await act(async () => tree!.update(<Home />));
  expect(home!.data).toBeNull();
  expect(home!.error).toBeTruthy();
  await act(() => home!.reload());
  expect(home!.data).toEqual(second);
  expect(home!.error).toBe('');
  await act(() => tree!.unmount());
});
