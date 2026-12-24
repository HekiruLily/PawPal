import { backendRevision } from './previewCache';
import type { Store } from './storeApi';
import type { Groomer } from './groomerApi';
import { backendRequest, jsonBody } from './backendSession';

export type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'expired';
export type AppointmentFilters = {
  includeTotal?: boolean;
  view?: 'all' | 'upcoming' | 'history' | 'today' | 'agenda';
  status?: AppointmentStatus;
  q?: string;
  date?: string;
  groomerId?: number;
  size?: number;
};
export type Appointment = {
  aid: number;
  reference?: string;
  version: number;
  updatedAt?: string;
  status: AppointmentStatus;
  startTime: string;
  finishTime?: string | null;
  durationMinutes: number;
  totalPrice: number;
  discount?: number;
  petId?: number;
  firebasePetId?: string;
  petName: string;
  petImageURL?: string;
  serviceNames?: string[];
  serviceIds?: number[];
  serviceName?: string;
  groomerId?: number;
  groomerName?: string;
  customerName?: string;
  username?: string;
  phoneNumber?: string;
  editCount?: number;
  items?: {
    veterinary?: boolean;
    serviceId: number;
    firebaseServiceId?: string;
    serviceName: string;
    price: number;
    duration: number;
  }[];
};
export type Quote = {
  subtotal: number;
  discount: number;
  totalPrice: number;
  durationMinutes: number;
};
export type Slot = { startTime: string; groomerId: number };
export type BookingDraft = {
  firebasePetId: string;
  firebaseServiceIds: string[];
  groomerId?: number | null;
  startTime: string;
  expectedTotal: number;
  expectedDuration: number;
  expectedDiscount: number;
};

export type Review = {
  id: number;
  username: string;
  serviceNames: string;
  stars: number;
  content: string;
  imageUrl: string;
  reply?: string | null;
  repliedAt?: string | null;
};
export type InvoiceData = {
  paid: boolean;
  canReview: boolean;
  review?: Review;
  invoice?: {
    amount: number;
    discount: number;
    method: string | null;
    paidAt: string;
    storeName: string;
    address: string;
    petName: string;
    groomerName: string;
  };
  items?: Appointment['items'];
};
export type CustomerHome = {
  unreadCount?: number;
  store: Store;
  team: Groomer[];
  appointments: Appointment[];
};

export const appointmentApi = {
  home: () => backendRequest('/Appointment/api/home') as Promise<CustomerHome>,
  invoice: (aid: number) =>
    backendRequest(`/api/appointments/${aid}/invoice`) as Promise<InvoiceData>,
  postReview: (
    aid: number,
    input: Pick<Review, 'stars' | 'content' | 'imageUrl'>,
  ) =>
    backendRequest(
      `/api/appointments/${aid}/review`,
      jsonBody('POST', input),
    ) as Promise<Review>,
  list: <T extends AppointmentFilters & { page?: number } = {}>(
    manager = false,
    filters?: T,
  ) =>
    backendRequest(
      (manager
        ? '/maintain/api/appointments'
        : '/Appointment/api/appointments') +
        (filters
          ? '?' +
            new URLSearchParams(
              Object.entries(filters)
                .filter(([, value]) => value !== undefined && value !== '')
                .map(([key, value]) => [key, String(value)]),
            ).toString()
          : ''),
      {},
      manager,
    ) as Promise<
      'includeTotal' extends keyof T
        ? Appointment[] | { items: Appointment[]; total: number }
        : Appointment[]
    >,
  managerCapabilities: () =>
    backendRequest(
      '/maintain/api/appointments/capabilities',
      {},
      true,
    ) as Promise<{
      managerRescheduleEnabled: boolean;
    }>,
  managerDetail: (aid: number) =>
    backendRequest(
      `/maintain/api/appointments/${aid}`,
      {},
      true,
    ) as Promise<Appointment>,
  rescheduleSlots: (item: Appointment, date: string) =>
    backendRequest(
      `/maintain/api/appointments/${
        item.aid
      }/reschedule-slots?date=${encodeURIComponent(date)}&version=${
        item.version
      }`,
      {},
      true,
    ) as Promise<Slot[]>,
  reschedule: (item: Appointment, startTime: string) =>
    backendRequest(
      `/maintain/api/appointments/${item.aid}/reschedule`,
      jsonBody('POST', { startTime, version: item.version }),
      true,
    ) as Promise<Appointment>,
  quote: (firebasePetId: string, firebaseServiceIds: string[]) =>
    backendRequest(
      '/Appointment/api/quote',
      jsonBody('POST', { firebasePetId, firebaseServiceIds }),
    ) as Promise<Quote>,
  availability: (
    date: string,
    firebasePetId: string,
    firebaseServiceIds: string[],
    groomerId?: number,
    editingAid?: number,
    version?: number,
  ) =>
    backendRequest(
      `/Appointment/api/availability?date=${encodeURIComponent(date)}`,
      jsonBody('POST', {
        firebasePetId,
        firebaseServiceIds,
        groomerId,
        editingAid,
        version,
      }),
    ) as Promise<{ quote: Quote; slots: Slot[] }>,
  slots: (
    date: string,
    firebasePetId: string,
    firebaseServiceIds: string[],
    groomerId?: number,
    editingAid?: number,
    version?: number,
  ) =>
    backendRequest(
      `/Appointment/api/slots?date=${encodeURIComponent(date)}`,
      jsonBody('POST', {
        firebasePetId,
        firebaseServiceIds,
        groomerId,
        editingAid,
        version,
      }),
    ) as Promise<Slot[]>,
  create: (draft: BookingDraft) =>
    backendRequest(
      '/Appointment/api/appointments',
      jsonBody('POST', draft),
    ) as Promise<Appointment>,
  update: (aid: number, version: number, draft: BookingDraft) =>
    backendRequest(
      `/Appointment/api/appointments/${aid}`,
      jsonBody('PUT', { ...draft, version }),
    ) as Promise<Appointment>,
  cancel: (item: Appointment) =>
    backendRequest(
      `/Appointment/api/appointments/${item.aid}/cancel?version=${item.version}`,
      { method: 'POST' },
    ) as Promise<Appointment>,
  status: (
    item: Appointment,
    status: AppointmentStatus,
    groomerId?: number,
    paymentMethod?: 'cash' | 'transfer',
  ) =>
    backendRequest(
      `/maintain/api/appointments/${item.aid}/status`,
      jsonBody('POST', {
        status,
        groomerId,
        version: item.version,
        paymentMethod,
      }),
      true,
    ) as Promise<Appointment>,
  assign: (item: Appointment, groomerId: number) =>
    backendRequest(
      `/maintain/api/appointments/${item.aid}/assign`,
      jsonBody('POST', { groomerId, version: item.version }),
      true,
    ) as Promise<Appointment>,
};

// One handoff from verified customer sign-in to the first focused home screen.
export function prepareCustomerHome(uid: string) {
  const revision = backendRevision;
  const started = Date.now();
  let pending: Promise<CustomerHome> | undefined = appointmentApi.home();
  pending.catch(() => {
    pending = undefined;
  });
  return {
    cancel() {
      pending = undefined;
    },
    take(currentUid: string) {
      const request = pending;
      pending = undefined;
      const age = Date.now() - started;
      return currentUid === uid &&
        revision === backendRevision &&
        age >= 0 &&
        age < 5000
        ? request
        : undefined;
    },
  };
}
