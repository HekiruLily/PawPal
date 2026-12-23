import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Share } from 'react-native';
import {
  useGroomers,
  usePublicGroomerDetail,
  usePublicGroomers,
} from '../src/hooks/useGroomers';
import { useManagerStats } from '../src/hooks/useManagerStats';
import { useReports } from '../src/hooks/useReports';
import { groomerApi, type Groomer, type PublicGroomerFilters } from '../src/api/groomerApi';
import {
  managerApi,
  ReportFilter,
  ReportPeriod,
  ReportSummary,
} from '../src/api/managerApi';
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(callback, [callback]),
}));
let mockUid = 'alice';
let mockRole = 'manager';
const mockShowError = jest.fn();
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: mockUid, role: mockRole } }),
}));
jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({ showError: mockShowError }),
}));
jest.mock('../src/api/groomerApi', () => ({
  groomerApi: {
    list: jest.fn(),
    listPublic: jest.fn(),
    getPublicById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    setAccepting: jest.fn(),
  },
}));
jest.mock('../src/api/backendSession', () => ({}));
jest.mock('../src/api/managerApi', () => ({
  ...jest.requireActual('../src/api/managerApi'),
  managerApi: {
    getDashboard: jest.fn(),
    getReportSummary: jest.fn(),
    getReportCsv: jest.fn(),
  },
}));
const summary = (revenue: number): ReportSummary => ({
  revenue,
  totalAppointments: 1,
  uniqueCustomerCount: 1,
  statusCounts: {},
  serviceCounts: {},
  daily: [],
});
let staff: ReturnType<typeof useGroomers>;
let publicStaff: ReturnType<typeof usePublicGroomers>;
let publicStaffDetail: ReturnType<typeof usePublicGroomerDetail>;
let stats: ReturnType<typeof useManagerStats>;
let reports: ReturnType<typeof useReports>;
function Staff({ manager = false }) {
  staff = useGroomers(manager);
  return null;
}
function PublicStaff({ filters }: { filters?: PublicGroomerFilters }) {
  publicStaff = usePublicGroomers(filters);
  return null;
}
function PublicStaffDetail({ gid }: { gid: number }) {
  publicStaffDetail = usePublicGroomerDetail(gid);
  return null;
}
function Stats({ period = '7' }: { period?: ReportPeriod }) {
  stats = useManagerStats(period);
  return null;
}
function Reports({ period = '7' }: { period?: ReportFilter }) {
  reports = useReports(period);
  return null;
}
beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  mockUid = 'alice';
  mockRole = 'manager';
  (groomerApi.list as jest.Mock)
    .mockReset()
    .mockResolvedValue([{ gid: 1, name: 'Manager staff' }]);
  (groomerApi.listPublic as jest.Mock)
    .mockReset()
    .mockResolvedValue([{ gid: 2, name: 'Public staff' }]);
  (groomerApi.getPublicById as jest.Mock)
    .mockReset()
    .mockResolvedValue({ gid: 2, name: 'Public staff' });
  (managerApi.getDashboard as jest.Mock)
    .mockReset()
    .mockResolvedValue(summary(100));
  (managerApi.getReportSummary as jest.Mock)
    .mockReset()
    .mockResolvedValue(summary(100));
  (managerApi.getReportCsv as jest.Mock).mockReset();
});
test('public staff never uses manager reads or writes; switching scope loads manager data', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Staff />);
  });
  expect(staff.items[0].gid).toBe(2);
  expect(groomerApi.list).not.toHaveBeenCalled();
  await expect(staff.create({ name: 'forbidden' })).rejects.toThrow('quản lý');
  expect(groomerApi.create).not.toHaveBeenCalled();
  await act(async () => tree!.update(<Staff manager />));
  expect(staff.items[0].gid).toBe(1);
  expect(groomerApi.list).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
});

test('public groomers passes filters and discards stale responses when filters change', async () => {
  let resolveOld!: (value: Groomer[]) => void;
  (groomerApi.listPublic as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce([{ gid: 5, name: 'BS. Đức', veterinary: true }]);
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<PublicStaff filters={{ q: 'anh' }} />);
  });
  expect(groomerApi.listPublic).toHaveBeenCalledWith({ q: 'anh' });
  await act(async () =>
    tree.update(<PublicStaff filters={{ q: 'anh', veterinary: true }} />),
  );
  expect(groomerApi.listPublic).toHaveBeenLastCalledWith({
    q: 'anh',
    veterinary: true,
  });
  await act(async () =>
    resolveOld([{ gid: 9, name: 'Stale groomer', gender: 'Nữ', rank: 1 }]),
  );
  expect(publicStaff.items).toHaveLength(1);
  expect(publicStaff.items[0].gid).toBe(5);
  expect(groomerApi.list).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('public groomer detail loads by gid, surfaces 404 status, and discards stale responses', async () => {
  let resolveFirst!: (value: Groomer) => void;
  (groomerApi.getPublicById as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveFirst = resolve;
        }),
    )
    .mockRejectedValueOnce(
      Object.assign(new Error('Không tìm thấy nhân viên.'), { status: 404 }),
    );
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<PublicStaffDetail gid={3} />);
  });
  await act(async () => tree.update(<PublicStaffDetail gid={9} />));
  await act(async () =>
    resolveFirst({ gid: 3, name: 'Linh cũ', gender: 'Nữ', rank: 2 }),
  );
  expect(publicStaffDetail.data).toBeNull();
  expect(publicStaffDetail.errorStatus).toBe(404);
  expect(groomerApi.getPublicById).toHaveBeenLastCalledWith(9);
  await act(() => tree.unmount());
});
test('dashboard uses API periods and ignores late responses after account or role changes', async () => {
  let resolveOld: (value: ReportSummary) => void;
  (managerApi.getDashboard as jest.Mock).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveOld = resolve;
      }),
  );
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Stats />);
  });
  expect(managerApi.getDashboard).toHaveBeenCalledWith('7');
  mockUid = 'bob';
  await act(async () => tree!.update(<Stats period="30" />));
  expect(managerApi.getDashboard).toHaveBeenLastCalledWith('30');
  await act(async () => resolveOld!(summary(9999)));
  expect(stats.data?.revenue).toBe(100);
  mockRole = 'customer';
  (managerApi.getDashboard as jest.Mock).mockRejectedValueOnce(
    new Error('Cần quyền quản lý.'),
  );
  await act(async () => tree!.update(<Stats period="30" />));
  expect(stats.data).toBeNull();
  expect(stats.error).toContain('quản lý');
  await act(() => tree!.unmount());
});
test('report CSV loads on demand and cannot display a previous period response', async () => {
  let resolveOld: (value: string) => void;
  (managerApi.getReportCsv as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce('all-period-csv');
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Reports />);
  });
  expect(managerApi.getReportCsv).not.toHaveBeenCalled();
  let pending: Promise<void>;
  await act(() => {
    pending = reports.exportCsv(false);
  });
  await act(async () => tree!.update(<Reports period="all" />));
  await act(async () => {
    resolveOld!('old-csv');
    await pending!;
  });
  expect(reports.csv).toBe('');
  expect(reports.preview).toBe(false);
  await act(async () => {
    await reports.exportCsv(false);
  });
  expect(managerApi.getReportCsv).toHaveBeenLastCalledWith('all');
  expect(reports.preview).toBe(true);
  expect(reports.csv).toBe('all-period-csv');
  await act(() => tree!.unmount());
});
test('custom date bounds discard late summary and CSV responses after returning to the same range', async () => {
  const first = { from: '2026-12-10', to: '2026-12-12' };
  const second = { from: '2026-12-10', to: '2026-12-13' };
  let resolveSummary!: (value: ReportSummary) => void;
  let resolveCsv!: (value: string) => void;
  (managerApi.getReportSummary as jest.Mock)
    .mockResolvedValueOnce(summary(100))
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveSummary = resolve;
        }),
    )
    .mockResolvedValueOnce(summary(300));
  (managerApi.getReportCsv as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveCsv = resolve;
        }),
    )
    .mockResolvedValueOnce('current-range-csv');
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Reports period={first} />);
  });
  let pending!: Promise<void>;
  await act(() => {
    pending = reports.exportCsv(false);
  });
  await act(async () => tree.update(<Reports period={second} />));
  await act(async () => tree.update(<Reports period={{ ...first }} />));
  await act(async () => {
    resolveSummary(summary(200));
    resolveCsv('old-range-csv');
    await pending;
  });
  expect(jest.mocked(managerApi.getReportSummary).mock.calls).toEqual([
    [first],
    [second],
    [first],
  ]);
  expect(reports.data?.revenue).toBe(300);
  expect(reports.preview).toBe(false);
  expect(reports.csv).toBe('');
  await act(async () => reports.exportCsv(false));
  expect(managerApi.getReportCsv).toHaveBeenLastCalledWith(first);
  expect(reports.csv).toBe('current-range-csv');
  await act(() => tree.unmount());
});
test('a CSV pending across logout or role revocation never opens native sharing', async () => {
  let resolveOld: (value: string) => void;
  (managerApi.getReportCsv as jest.Mock).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveOld = resolve;
      }),
  );
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction, activityType: '' });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Reports />);
  });
  let pending: Promise<void>;
  await act(() => {
    pending = reports.exportCsv(true);
  });
  mockRole = 'customer';
  await act(async () => tree!.update(<Reports />));
  await act(async () => {
    resolveOld!('private-old-csv');
    await pending!;
  });
  expect(share).not.toHaveBeenCalled();
  expect(reports.csv).toBe('');
  await act(() => tree!.unmount());
});
test('unmounted dashboard hooks do not reload', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Stats />);
  });
  await act(() => tree!.unmount());
  const count = (managerApi.getDashboard as jest.Mock).mock.calls.length;
  await act(async () => {
    await stats.reload();
  });
  expect(managerApi.getDashboard).toHaveBeenCalledTimes(count);
});

test('CSV errors from an earlier focus/period cannot appear after returning to that period', async () => {
  let rejectOld: (reason: Error) => void;
  (managerApi.getReportCsv as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectOld = reject;
      }),
  );
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Reports />);
  });
  let pending: Promise<void>;
  await act(() => {
    pending = reports.exportCsv(false);
  });
  await act(async () => tree!.update(<Reports period="30" />));
  await act(async () => tree!.update(<Reports period="7" />));
  await act(async () => {
    rejectOld!(new Error('stale network failure'));
    await pending!;
  });
  await act(() => tree!.unmount());
  expect(mockShowError).not.toHaveBeenCalled();
});
test('two CSV taps before a render create one export request', async () => {
  let resolveCsv: (text: string) => void;
  const response = new Promise<string>(resolve => {
    resolveCsv = resolve;
  });
  (managerApi.getReportCsv as jest.Mock).mockImplementation(() => response);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Reports />);
  });
  let first: Promise<void>, second: Promise<void>;
  await act(() => {
    first = reports.exportCsv(false);
    second = reports.exportCsv(false);
  });
  const calls = (managerApi.getReportCsv as jest.Mock).mock.calls.length;
  await act(async () => {
    resolveCsv!('csv');
    await Promise.all([first!, second!]);
  });
  await act(() => tree!.unmount());
  expect(calls).toBe(1);
});

test('period previews reuse only the same account and expire on return', async () => {
  jest.useFakeTimers();
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = Renderer.create(<Reports />);
    });
    (managerApi.getReportSummary as jest.Mock).mockResolvedValue(summary(300));
    await act(async () => tree!.update(<Reports period="30" />));
    expect(reports.data?.revenue).toBe(300);
    await act(async () => tree!.update(<Reports />));
    expect(reports.data?.revenue).toBe(100);
    expect(managerApi.getReportSummary).toHaveBeenCalledTimes(2);
    await act(async () => {
      jest.advanceTimersByTime(15000);
    });
    expect(reports.data?.revenue).toBe(300);
    expect(managerApi.getReportSummary).toHaveBeenCalledTimes(3);
    mockUid = 'bob';
    await act(async () => tree!.update(<Reports period="30" />));
    mockUid = 'alice';
    await act(async () => tree!.update(<Reports />));
    expect(managerApi.getReportSummary).toHaveBeenCalledTimes(5);
    expect(managerApi.getReportCsv).not.toHaveBeenCalled();
  } finally {
    await act(() => tree!.unmount());
    jest.useRealTimers();
  }
});
