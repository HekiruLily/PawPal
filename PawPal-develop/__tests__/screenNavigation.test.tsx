import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { AppNavigator } from '../src/navigation/AppNavigator';
import { ToastProvider } from '../src/context/ToastContext';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HomeScreen } from '../src/screens/HomeScreen';
import { BookingScreen } from '../src/screens/BookingScreen';
import { ServiceListScreen } from '../src/screens/ServiceListScreen';
import { PetListScreen } from '../src/screens/PetListScreen';
import { AppointmentListScreen } from '../src/screens/AppointmentListScreen';
import { ManagerDashboardScreen } from '../src/screens/ManagerDashboardScreen';
import { ManageAppointmentsScreen } from '../src/screens/ManageAppointmentsScreen';
import { ManageServicesScreen } from '../src/screens/ManageServicesScreen';
import { ManageGroomersScreen } from '../src/screens/ManageGroomersScreen';
import { GroomerScheduleScreen } from '../src/screens/GroomerScheduleScreen';
import { ManagerAccountScreen } from '../src/screens/ManagerAccountScreen';
import { ManagePetsScreen } from '../src/screens/ManagePetsScreen';
import { ManagePetDetailScreen } from '../src/screens/ManagePetDetailScreen';
import { ManageUsersScreen } from '../src/screens/ManageUsersScreen';
import { ManageUserDetailScreen } from '../src/screens/ManageUserDetailScreen';
import { ManageUserFormScreen } from '../src/screens/ManageUserFormScreen';
import { ReportsScreen } from '../src/screens/ReportsScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { ChipFilterBar } from '../src/components/ChipFilterBar';
import { MetricGrid } from '../src/components/ReportCharts';
import { AppointmentCard } from '../src/components/AppointmentCard';
import { FormField } from '../src/components/FormField';
import { appointmentApi } from '../src/api/appointmentApi';
import { managerApi, type ManagerCustomerDetail, type ManagerPetDetail } from '../src/api/managerApi';
import type { Groomer } from '../src/api/groomerApi';
jest.setTimeout(20000);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('react-native-vector-icons/FontAwesome', () => 'FontAwesome');
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(),
}));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('../src/services/firebaseService', () => ({
  getFirebase: jest.fn(),
}));
jest.mock('../src/api/petApi', () => ({
  observePets: (next: Function) => {
    next([
      {
        id: '-pet',
        name: 'Bơ',
        species: 'Chó',
        breed: '',
        age: 2,
        size: 'Vừa',
        gender: 'Cái',
        notes: '',
        imageURL: '',
      },
    ]);
    return jest.fn();
  },
}));
jest.mock('../src/api/serviceApi', () => ({
  observeServices: (next: Function) => {
    next([
      {
        id: '-service',
        name: 'Tắm & sấy khô',
        category: 'Tắm',
        price: 180000,
        duration: 60,
        description: '',
        active: true,
        imageURL: '',
        revision: 0,
      },
    ]);
    return jest.fn();
  },
}));
jest.mock('../src/api/profileApi', () => ({
  observeProfile: (next: Function) => {
    next({
      name: 'Anh Thư',
      email: 'customer@pawpal.test',
      phoneNumber: '0912345678',
      address: '',
    });
    return jest.fn();
  },
}));
jest.mock('../src/hooks/useApiData', () => ({
  useApiData: (load: () => Promise<unknown>, key = '') => key === 'users' || /^(manager-pet|customers?|customer-pets|customer-form):/.test(key) ||
    (mockDashboardUsesApi && ['7', '30', 'all'].includes(key))
    ? jest.requireActual('../src/hooks/useApiData').useApiData(load, key)
    : ({
    data: null,
    error: 'Đang chờ kết nối dữ liệu',
    loading: false,
    reload: jest.fn(),
  }),
}));
jest.mock('../src/hooks/useGroomers', () => ({
  useGroomers: () => ({ items: mockGroomers, loading: false }),
}));
jest.mock('../src/api/appointmentApi', () => ({
  appointmentApi: {
    list: jest.fn().mockResolvedValue([]),
    managerCapabilities: jest.fn().mockResolvedValue({
      managerRescheduleEnabled: false,
    }),
  },
}));
let mockGroomers: Partial<Groomer>[] = [];
let mockDashboardUsesApi = false;
const mockAuth = {
  user: {
    uid: 'customer',
    name: 'Anh Thư',
    email: 'customer@pawpal.test',
    role: 'customer',
  },
  loading: false,
  configured: true,
  error: '',
  logout: jest.fn(),
};
let tree: TestRenderer.ReactTestRenderer;
async function render() {
  await act(async () => {
    tree = TestRenderer.create(
      <SafeAreaProvider>
        <ToastProvider>
          <NavigationContainer>
            <AppNavigator />
          </NavigationContainer>
        </ToastProvider>
      </SafeAreaProvider>,
    );
  });
}
async function press(label: string) {
  const button = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
  expect(button).toBeDefined();
  await act(async () => button.props.onPress());
}
afterEach(async () => {
  if (tree) await act(() => tree.unmount());
  mockGroomers = [];
  mockDashboardUsesApi = false;
  jest.mocked(appointmentApi.list).mockReset().mockResolvedValue([]);
  jest.restoreAllMocks();
});

test('customer reaches all five tabs, exits booking, and opens profile', async () => {
  mockAuth.user.role = 'customer';
  await render();
  expect(tree.root.findAllByType(HomeScreen)).toHaveLength(1);
  await press('Lịch sử');
  expect(
    tree.root.findByType(AppointmentListScreen).findAllByType(ChipFilterBar)[0]
      .props.value,
  ).toBe('Lịch sử');
  await press('Trang chủ');
  await press('Xem lịch ›');
  expect(
    tree.root.findByType(AppointmentListScreen).findAllByType(ChipFilterBar)[0]
      .props.value,
  ).toBe('Sắp tới');
  await press('Dịch vụ');
  expect(tree.root.findAllByType(ServiceListScreen)).toHaveLength(1);
  await press('Lịch hẹn');
  expect(tree.root.findAllByType(AppointmentListScreen)).toHaveLength(1);
  await press('Thú cưng');
  expect(tree.root.findAllByType(PetListScreen)).toHaveLength(1);
  await press('Đặt lịch');
  expect(tree.root.findAllByType(BookingScreen)).toHaveLength(1);
  expect(
    tree.root.findAll(
      node =>
        node.props.accessibilityLabel === 'Trang chủ' &&
        typeof node.props.onPress === 'function',
    ),
  ).toHaveLength(0);
  await press('Đóng đặt lịch');
  await press('Hồ sơ của tôi');
  expect(tree.root.findAllByType(ProfileScreen)).toHaveLength(1);
});
test('manager reaches five working tabs and the reports screen', async () => {
  mockAuth.user.role = 'manager';
  await render();
  expect(tree.root.findAllByType(ManagerDashboardScreen)).toHaveLength(1);
  await press('Lịch hẹn cần xử lý');
  expect(
    tree.root.findByType(ManageAppointmentsScreen).findByType(FormField).props
      .value,
  ).toBe('Chờ xác nhận');
  await press('Tổng quan');
  await press('Xem tất cả ›');
  expect(
    tree.root.findByType(ManageAppointmentsScreen).findByType(FormField).props
      .value,
  ).toBe('Tất cả');
  await press('Lịch hẹn');
  expect(tree.root.findAllByType(ManageAppointmentsScreen)).toHaveLength(1);
  await press('Dịch vụ');
  expect(tree.root.findAllByType(ManageServicesScreen)).toHaveLength(1);
  await press('Nhân viên');
  expect(tree.root.findAllByType(ManageGroomersScreen)).toHaveLength(1);
  await press('Tài khoản');
  expect(tree.root.findAllByType(ManagerAccountScreen)).toHaveLength(1);
  await press('Báo cáo thống kê');
  expect(tree.root.findAllByType(ReportsScreen)).toHaveLength(1);
});

test('manager dashboard can retry an unavailable pet total and displays zero as a count', async () => {
  mockAuth.user.role = 'manager';
  mockDashboardUsesApi = true;
  const summary = {
    revenue: 180000,
    uniqueCustomerCount: 2,
    totalAppointments: 3,
    customerCount: 4,
    pendingAppointments: 1,
    statusCounts: { completed: 2 },
    serviceCounts: {},
    daily: [],
  };
  const dashboard = jest.spyOn(managerApi, 'getDashboard')
    .mockResolvedValueOnce({ ...summary, petCount: null })
    .mockResolvedValueOnce({ ...summary, petCount: 0 })
    .mockResolvedValue({ ...summary, petCount: 5 });
  await render();

  const metricValues = () => tree.root.findByType(MetricGrid)
    .findAllByType(Text).map(text => text.props.children);
  expect(metricValues()).toContain('Chưa tải được');
  expect(metricValues()).toContain(4);
  await press('Thử lại tổng thú cưng');
  expect(dashboard).toHaveBeenCalledTimes(2);
  expect(metricValues()).toContain(0);
  expect(metricValues()).not.toContain('Chưa tải được');

  await press('30 ngày');
  expect(dashboard).toHaveBeenLastCalledWith('30');
  expect(metricValues()).toContain(5);
});

const customerDetail: ManagerCustomerDetail = {
  uid: 41,
  name: 'Ánh Thư',
  email: 'anh-thu@example.test',
  username: null,
  phoneNumber: '0901234567',
  address: '',
  kind: 'contact',
  registrationTime: null,
  version: 'first',
  archivedAt: null,
};

test('manager opens the selected customer, pages history, and archives back to the same search', async () => {
  mockAuth.user.role = 'manager';
  const search = jest.spyOn(managerApi, 'searchUsers').mockResolvedValue([{ ...customerDetail, role: 'customer' }]);
  const getDetail = jest.spyOn(managerApi, 'getUserDetail').mockResolvedValue(customerDetail);
  const pets = jest.spyOn(managerApi, 'getUserPets').mockResolvedValue([]);
  const history = jest.spyOn(managerApi, 'getUserAppointments').mockImplementation(async (_uid, page) => ({
    page,
    size: 20,
    hasNext: page === 0,
    items: [{
      aid: 56 + page,
      version: 0,
      petName: page === 0 ? 'Bơ' : 'Miu',
      startTime: '2026-12-22T09:30:00+07:00',
      durationMinutes: 60,
      totalPrice: 180000,
      status: 'completed',
    }],
  }));
  const archive = jest.spyOn(managerApi, 'archiveUser').mockResolvedValue({});
  const dialog = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render();
  await press('Tài khoản');
  await press('Quản lý khách hàng');
  const input = () => tree.root.findByType(ManageUsersScreen).findByType(TextInput);
  await act(async () => input().props.onChangeText('Anh Thu'));
  await act(async () => input().props.onSubmitEditing());
  expect(search).toHaveBeenLastCalledWith('Anh Thu', false);
  await press('Xem hồ sơ Ánh Thư');
  expect(getDetail).toHaveBeenCalledWith(41);
  expect(pets).toHaveBeenCalledWith(41);
  await press('Tải thêm lịch hẹn');
  expect(history.mock.calls).toEqual([[41, 0], [41, 1]]);
  expect(tree.root.findByType(ManageUserDetailScreen).findAllByType(AppointmentCard).map(card => card.props.item.petName))
    .toEqual(['Bơ', 'Miu']);
  await press('Lưu trữ hồ sơ');
  const confirm = dialog.mock.calls[0][2]?.find(button => button.text === 'Lưu trữ');
  await act(async () => confirm?.onPress?.());
  expect(archive).toHaveBeenCalledWith(41);
  expect(input().props.value).toBe('Anh Thu');
  await press('Đã lưu trữ');
  expect(search).toHaveBeenLastCalledWith('Anh Thu', true);
});

test('manager retries creation with the same key and saves an edit using the loaded version', async () => {
  mockAuth.user.role = 'manager';
  jest.spyOn(managerApi, 'searchUsers').mockResolvedValue([]);
  jest.spyOn(managerApi, 'getUserDetail').mockResolvedValue(customerDetail);
  jest.spyOn(managerApi, 'getUserPets').mockResolvedValue([]);
  jest.spyOn(managerApi, 'getUserAppointments').mockResolvedValue({ items: [], page: 0, size: 20, hasNext: false });
  const create = jest.spyOn(managerApi, 'createUser')
    .mockRejectedValueOnce(Object.assign(new Error('Tạm mất kết nối'), { status: 503 }))
    .mockResolvedValueOnce(customerDetail);
  const update = jest.spyOn(managerApi, 'updateUser').mockResolvedValue({ ...customerDetail, name: 'Ánh Thư mới' });
  const field = (label: string) => tree.root.findByType(ManageUserFormScreen)
    .findAllByType(FormField).find(item => item.props.label === label)!;
  await render();
  await press('Tài khoản');
  await press('Quản lý khách hàng');
  await press('Thêm khách hàng');
  await act(async () => field('Họ và tên').props.onChangeText('Ánh Thư'));
  await act(async () => field('Số điện thoại').props.onChangeText('0901234567'));
  await press('Lưu hồ sơ');
  await press('Thử lại yêu cầu tạo');
  expect(create.mock.calls).toHaveLength(2);
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  await press('Chỉnh sửa');
  await act(async () => field('Họ và tên').props.onChangeText('Ánh Thư mới'));
  await press('Lưu hồ sơ');
  expect(update).toHaveBeenCalledWith(41, expect.objectContaining({ name: 'Ánh Thư mới', version: 'first' }));
});

test('manager searches pets, opens the correct owner, and saves with a reviewed version', async () => {
  mockAuth.user.role = 'manager';
  const pet: ManagerPetDetail = {
    petKey: 'sql:12', name: 'Bông', species: 'Chó', ownerName: 'Ánh Thư',
    imageURL: '/uploads/legacy.jpg', breed: '', age: 3, size: 'Vừa',
    gender: 'Không rõ', notes: '', version: 'first',
  };
  const other = { ...pet, petKey: 'firebase:other:-pet', ownerName: 'Ngọc Anh' };
  const listPets = jest.spyOn(managerApi, 'listPets').mockImplementation(async (q, page) => ({
    items: q ? [pet] : [other, pet], page, size: 20, total: q ? 1 : 2, hasNext: false,
  }));
  const getPet = jest.spyOn(managerApi, 'getPet').mockResolvedValueOnce(pet)
    .mockResolvedValueOnce({ ...pet, notes: 'Đã đổi trên máy khác', version: 'second' });
  const update = jest.spyOn(managerApi, 'updatePet')
    .mockRejectedValueOnce(Object.assign(new Error('Hồ sơ đã thay đổi.'), { status: 409 }))
    .mockResolvedValueOnce({ ...pet, name: 'Bông mới', version: 'third' });

  await render();
  await press('Tài khoản');
  await press('Quản lý thú cưng');
  expect(listPets).toHaveBeenCalledWith('', 0);
  const search = () => tree.root.findByType(ManagePetsScreen).findByType(TextInput);
  await act(async () => search().props.onChangeText('Anh Thu'));
  await act(async () => search().props.onSubmitEditing());
  expect(listPets).toHaveBeenLastCalledWith('Anh Thu', 0);
  await press('Xem hồ sơ Bông, Ánh Thư');
  expect(getPet).toHaveBeenCalledWith('sql:12');
  await press('Chỉnh sửa');
  const petName = () => tree.root.findByType(ManagePetDetailScreen).findAllByType(FormField)
    .find(field => field.props.label === 'Tên thú cưng')!;
  await act(async () => petName().props.onChangeText('Bông mới'));
  await press('Lưu');
  expect(update.mock.calls[0][1]).toEqual(expect.objectContaining({ name: 'Bông mới', version: 'first' }));
  expect(update.mock.calls[0][1]).not.toHaveProperty('imageURL');
  await press('Tải hồ sơ mới nhất');
  expect(petName().props.value).toBe('Bông mới');
  expect(tree.root.findAllByType(Text).some(node => node.props.children === 'Đã đổi trên máy khác')).toBe(true);
  await press('Dùng phiên bản mới để tiếp tục');
  await press('Lưu');
  expect(update).toHaveBeenLastCalledWith('sql:12', expect.objectContaining({ name: 'Bông mới', version: 'second' }));
  await press('Quay lại danh sách thú cưng');
  expect(search().props.value).toBe('Anh Thu');
  expect(listPets).toHaveBeenLastCalledWith('Anh Thu', 0);
});

test('a late page for the old pet search does not change the new results', async () => {
  mockAuth.user.role = 'manager';
  const first = { petKey: 'sql:1', name: 'Bông', species: 'Chó', ownerName: null, imageURL: '' };
  const late = { ...first, petKey: 'sql:2', name: 'Bơ' };
  const match = { ...first, petKey: 'sql:3', name: 'Đậu' };
  type Page = Awaited<ReturnType<typeof managerApi.listPets>>;
  let finishOldPage: (page: Page) => void = () => {};
  const oldPage = new Promise<Page>(resolve => { finishOldPage = resolve; });
  jest.spyOn(managerApi, 'listPets').mockImplementation(async (q, page) => {
    if (q) return { items: [match], page, size: 20, total: 1, hasNext: false };
    if (page > 0) return oldPage;
    return { items: [first], page, size: 20, total: 2, hasNext: true };
  });

  await render();
  await press('Tài khoản');
  await press('Quản lý thú cưng');
  await press('Tải thêm thú cưng');
  const screen = () => tree.root.findByType(ManagePetsScreen);
  const search = () => screen().findByType(TextInput);
  await act(async () => search().props.onChangeText('dau'));
  await act(async () => search().props.onSubmitEditing());
  await act(async () => finishOldPage({ items: [late], page: 1, size: 20, total: 2, hasNext: false }));
  expect(screen().findAllByType(Text).map(node => node.props.children)).toContain('Đậu');
  expect(screen().findAllByType(Text).map(node => node.props.children)).not.toContain('Bơ');
});

test('manager opens each groomer schedule by ID and returns to the same search', async () => {
  mockAuth.user.role = 'manager';
  mockGroomers = [
    { gid: 3, name: 'Linh', upcomingAppointmentCount: 1 },
    {
      gid: 7,
      name: 'Linh',
      upcomingAppointmentCount: 0,
      acceptingAppointments: false,
    },
  ];
  const list = jest.mocked(appointmentApi.list);
  const scheduledAppointments: Awaited<ReturnType<typeof appointmentApi.list>> =
    [
      {
        aid: 41,
        version: 0,
        status: 'confirmed',
        petName: 'Bông',
        startTime: '2026-12-24T09:30:00+07:00',
        finishTime: '2026-12-24T10:30:00+07:00',
        durationMinutes: 60,
        totalPrice: 180000,
      },
    ];
  list.mockImplementation(async (_, filters) =>
    filters?.groomerId === 3 ? scheduledAppointments : [],
  );
  await render();
  await press('Nhân viên');
  const groomerSearch = () =>
    tree.root.findByType(ManageGroomersScreen).findByType(TextInput);
  await act(async () => groomerSearch().props.onChangeText('Lin'));
  await press('Xem 1 lịch sắp tới của Linh');
  expect(list).toHaveBeenLastCalledWith(true, {
    view: 'upcoming',
    groomerId: 3,
    page: 0,
    size: 10,
  });
  const schedule = () => tree.root.findByType(GroomerScheduleScreen);
  const visibleText = () =>
    schedule()
      .findAllByType(Text)
      .map(node => node.props.children);
  expect(visibleText()).toEqual(
    expect.arrayContaining(['Linh', 'Bông', '24/12/2026 · 09:30–10:30']),
  );
  await press('Quay lại danh sách nhân viên');
  expect(groomerSearch().props.value).toBe('Lin');
  await press('Xem 0 lịch sắp tới của Linh');
  expect(list).toHaveBeenLastCalledWith(true, {
    view: 'upcoming',
    groomerId: 7,
    page: 0,
    size: 10,
  });
  expect(visibleText()).toContain('Nhân viên này chưa có lịch sắp tới.');
  expect(visibleText()).not.toContain('Bông');
});
