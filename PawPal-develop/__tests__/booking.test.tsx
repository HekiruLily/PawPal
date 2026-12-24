import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useBooking } from '../src/hooks/useBooking';
import { appointmentApi } from '../src/api/appointmentApi';
import {
  selectionConflict,
  canCancel,
  effectiveStatus,
  storeDate,
} from '../src/utils/appointments';
import { reportCsv } from '../src/utils/reportCsv';
import type { Appointment } from '../src/api/appointmentApi';
import type { ServiceItem } from '../src/api/serviceApi';
jest.mock('../src/api/backendSession', () => ({
  backendRequest: jest.fn(),
  jsonBody: jest.fn(),
}));
const service: ServiceItem = {
  id: '1',
  name: 'Tắm',
  category: 'Tắm',
  description: '',
  price: 180000,
  duration: 60,
  active: true,
  imageURL: '',
  revision: 0,
};
const quote = {
  subtotal: 180000,
  discount: 27000,
  totalPrice: 153000,
  durationMinutes: 60,
};
const slot = { startTime: '2026-12-01T10:00:00+07:00', groomerId: 2 };
const appointment = {
  aid: 1,
  version: 4,
  status: 'pending',
  petName: 'Bơ',
  startTime: slot.startTime,
  durationMinutes: 60,
  totalPrice: 153000,
  editCount: 0,
} as Appointment;
let value: ReturnType<typeof useBooking>;
function Probe({
  pet = '1',
  date = '2026-12-01',
  revision = 0,
  editing = false,
}) {
  value = useBooking(
    pet,
    [{ ...service, revision }],
    date,
    undefined,
    true,
    editing ? appointment : undefined,
  );
  return null;
}
beforeEach(() => {
  jest.restoreAllMocks();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});
async function flushAvailability() {
  await act(async () => {
    jest.advanceTimersByTime(160);
  });
}

test('rejects overlapping packages in either order but permits unrelated services', () => {
  const pack = { ...service, id: 'pkg', packageItems: { '1': true as const } };
  expect(selectionConflict([service, pack])).toBeTruthy();
  expect(selectionConflict([pack, service])).toBeTruthy();
  expect(selectionConflict([pack, { ...pack, id: 'pkg2' }])).toBeTruthy();
  expect(selectionConflict([pack, { ...service, id: '2' }])).toBe('');
});
test('editing passes the version and refreshes the selected slot on service changes', async () => {
  const availability = jest
    .spyOn(appointmentApi, 'availability')
    .mockResolvedValue({ quote, slots: [slot] });
  let tree: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<Probe editing />);
  });
  await flushAvailability();
  expect(availability).toHaveBeenCalledWith(
    '2026-12-01',
    '1',
    ['1'],
    undefined,
    1,
    4,
  );
  await act(() => value!.setSlot(slot));
  await act(async () => {
    tree!.update(<Probe editing revision={1} />);
  });
  await flushAvailability();
  expect(availability).toHaveBeenCalledTimes(2);
  expect(value!.slot).toBeNull();
  await act(() => tree!.unmount());
});
test('Firebase keys are preserved for trusted backend mapping, not coerced into SQL ids', async () => {
  const api = jest
    .spyOn(appointmentApi, 'availability')
    .mockResolvedValue({ quote, slots: [slot] });
  let tree: TestRenderer.ReactTestRenderer;
  await act(() => {
    tree = TestRenderer.create(<Probe pet="-FirebasePushId" />);
  });
  await flushAvailability();
  expect(value!.error).toBe('');
  expect(api).toHaveBeenCalledWith(
    '2026-12-01',
    '-FirebasePushId',
    ['1'],
    undefined,
    undefined,
    undefined,
  );
  await act(() => tree!.unmount());
});
test('submission keeps the reviewed discount, duration, assigned staff and edit version', async () => {
  jest
    .spyOn(appointmentApi, 'availability')
    .mockResolvedValue({ quote, slots: [slot] });
  const update = jest
    .spyOn(appointmentApi, 'update')
    .mockResolvedValue(appointment);
  let tree: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<Probe />);
  });
  await flushAvailability();
  await act(() => value!.setSlot(slot));
  await act(async () => {
    expect(await value!.submit(appointment)).toEqual(appointment);
  });
  expect(update).toHaveBeenCalledWith(1, 4, {
    firebasePetId: '1',
    firebaseServiceIds: ['1'],
    groomerId: 2,
    startTime: slot.startTime,
    expectedTotal: 153000,
    expectedDuration: 60,
    expectedDiscount: 27000,
  });
  await act(() => tree!.unmount());
});
test('a stale price response cannot replace slots for a newly selected date', async () => {
  let resolveOld: (value: {
    quote: typeof quote;
    slots: (typeof slot)[];
  }) => void;
  jest
    .spyOn(appointmentApi, 'availability')
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValue({
      quote,
      slots: [{ ...slot, startTime: '2026-12-02T11:00:00+07:00' }],
    });
  let tree: TestRenderer.ReactTestRenderer;
  await act(() => {
    tree = TestRenderer.create(<Probe />);
  });
  await flushAvailability();
  await act(async () => tree!.update(<Probe date="2026-12-02" />));
  await flushAvailability();
  await act(async () => resolveOld!({ quote, slots: [slot] }));
  expect(value!.slots[0].startTime).toBe('2026-12-02T11:00:00+07:00');
  await act(() => tree!.unmount());
});
test.each([
  ['Giá đã thay đổi.', 'Giá đã thay đổi.'],
  [
    'Network request failed',
    'Chưa rõ kết quả. Kiểm tra Lịch hẹn trước khi gửi lại.',
  ],
])(
  'booking clears the slot and reports %s without resending',
  async (reason, message) => {
    jest
      .spyOn(appointmentApi, 'availability')
      .mockResolvedValue({ quote, slots: [slot] });
    jest.spyOn(appointmentApi, 'create').mockRejectedValue(new Error(reason));
    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<Probe />);
    });
    await flushAvailability();
    await act(() => value!.setSlot(slot));
    await act(async () => {
      expect(await value!.submit()).toBeNull();
    });
    expect(value!.error).toBe(message);
    expect(appointmentApi.create).toHaveBeenCalledTimes(1);
    expect(value!.slot).toBeNull();
    await act(() => tree!.unmount());
  },
);
test('cancellation and expiry use real instants, and the shop date is UTC+7', () => {
  const start = Date.parse(slot.startTime);
  expect(canCancel(appointment, start - 1)).toBe(true);
  expect(effectiveStatus(appointment, start)).toBe('expired');
  expect(
    canCancel({ ...appointment, status: 'confirmed' }, start - 86400000),
  ).toBe(true);
  expect(
    canCancel({ ...appointment, status: 'confirmed' }, start - 86399999),
  ).toBe(false);
  expect(storeDate(new Date('2026-12-01T18:00:00Z'))).toBe('2026-12-02');
});
test('CSV escapes quotes, newlines and spreadsheet formulas', () => {
  const csv = reportCsv([
    { ...appointment, customerName: '=SUM(1,2)', petName: 'Bơ "bé"\nnhỏ' },
  ]);
  expect(csv).toContain('"\'=SUM(1,2)"');
  expect(csv).toContain('"Bơ ""bé""\nnhỏ"');
});

test('rapid date changes fetch only the last date and unmount cancels queued work', async () => {
  const api = jest
    .spyOn(appointmentApi, 'availability')
    .mockResolvedValue({ quote, slots: [slot] });
  let tree: TestRenderer.ReactTestRenderer;
  await act(() => {
    tree = TestRenderer.create(<Probe />);
  });
  await act(() => {
    jest.advanceTimersByTime(55);
  });
  await act(() => tree!.update(<Probe date="2026-12-02" />));
  await act(() => {
    jest.advanceTimersByTime(55);
  });
  await act(() => tree!.update(<Probe date="2026-12-03" />));
  expect(api).not.toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(100);
  });
  expect(api).toHaveBeenCalledTimes(1);
  expect(api.mock.calls[0][0]).toBe('2026-12-03');
  await act(() => tree!.update(<Probe date="2026-12-04" />));
  await act(() => tree!.unmount());
  await flushAvailability();
  expect(api).toHaveBeenCalledTimes(1);
});
