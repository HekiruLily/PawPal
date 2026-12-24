import { backendRequest, backendRequestText, jsonBody } from './backendSession';
import { appointmentApi, Appointment } from './appointmentApi';
import type { Review } from './appointmentApi';
import type { PetDraft } from './petApi';

export type ManagerPetSummary = {
  petKey: string;
  name: string;
  species: string;
  ownerName: string | null;
  imageURL: string;
};
export type ManagerPetDetail = ManagerPetSummary & {
  breed: string;
  age: number | null;
  size: string;
  gender: string;
  notes: string;
  version: string;
};
export type ManagerPetPage = {
  items: ManagerPetSummary[];
  page: number;
  size: number;
  total: number;
  hasNext: boolean;
};
export type FeedbackPage = { items: Review[]; page: number; hasNext: boolean };
export type ManagerPetUpdate = Omit<PetDraft, 'age' | 'imageURL'> & {
  age: number;
  version: string;
  imageURL?: string;
};
export type ReportPeriod = '7' | '30' | 'all';
export type ReportDateRange = { from: string; to: string };
export type ReportFilter = ReportPeriod | ReportDateRange;

export function reportFilterQuery(filter: ReportFilter) {
  if (typeof filter === 'string') {
    return `period=${encodeURIComponent(filter)}`;
  }
  return `from=${encodeURIComponent(filter.from)}&to=${encodeURIComponent(
    filter.to,
  )}`;
}
export type UserSummary = {
  uid: number;
  username: string | null;
  firebaseUid?: string | null;
  name?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  address?: string | null;
  imageURL?: string | null;
  archivedAt?: string | null;
  role: 'customer' | 'manager';
};
export type ManagerCustomerDetail = Omit<
  UserSummary,
  'firebaseUid' | 'role'
> & {
  registrationTime: string | null;
  kind: 'contact' | 'firebase' | 'legacy';
  version: string | null;
};
export type CustomerContact = {
  name: string;
  phoneNumber: string;
  address: string;
  email?: string;
};
export type CustomerAppointmentPage = {
  items: Appointment[];
  page: number;
  size: number;
  hasNext: boolean;
};
export type ReportSummary = {
  totalAppointments: number;
  revenue: number;
  collected?: number;
  uniqueCustomerCount: number;
  statusCounts: Record<string, number>;
  serviceCounts: Record<string, number>;
  daily: { date: string; appointments: number; revenue: number }[];
  customerCount?: number;
  petCount?: number | null;
  pendingAppointments?: number;
};
export type ReportData = ReportSummary & { appointments: Appointment[] };
export async function getReportData(_year = new Date().getFullYear()) {
  const data = await managerApi.getReports('all');
  return { ...data, annual: [], quarterly: [] };
}
export const managerApi = {
  listPets: (q: string, page: number) =>
    backendRequest(
      `/maintain/api/pets?q=${encodeURIComponent(q)}&page=${page}&size=20`,
      {},
      true,
    ) as Promise<ManagerPetPage>,
  getPet: (petKey: string) =>
    backendRequest(
      `/maintain/api/pets/${encodeURIComponent(petKey)}`,
      {},
      true,
    ) as Promise<ManagerPetDetail>,
  updatePet: (petKey: string, update: ManagerPetUpdate) =>
    backendRequest(
      `/maintain/api/pets/${encodeURIComponent(petKey)}`,
      jsonBody('PUT', update),
      true,
    ) as Promise<ManagerPetDetail>,
  getDashboard: (period: ReportPeriod = '7') =>
    backendRequest(
      `/maintain/api/dashboard?period=${period}&summary=true`,
      {},
      true,
    ) as Promise<ReportSummary>,
  getReportSummary: (filter: ReportFilter = '7') =>
    backendRequest(
      `/maintain/api/reports?${reportFilterQuery(filter)}&summary=true`,
      {},
      true,
    ) as Promise<ReportSummary>,
  getReportCsv: (filter: ReportFilter = '7') =>
    backendRequestText(`/maintain/api/reports.csv?${reportFilterQuery(filter)}`),
  getReports: (filter: ReportFilter = '7') =>
    backendRequest(
      `/maintain/api/reports?${reportFilterQuery(filter)}`,
      {},
      true,
    ) as Promise<ReportData>,
  listUsers: (): Promise<UserSummary[]> => managerApi.searchUsers('', false),
  searchUsers: (q: string, archived = false) =>
    backendRequest(
      `/maintain/api/users?q=${encodeURIComponent(q)}${
        archived ? '&archived=true' : ''
      }`,
      {},
      true,
    ) as Promise<UserSummary[]>,
  getUserDetail: (uid: number) =>
    backendRequest(
      `/maintain/api/users/${uid}`,
      {},
      true,
    ) as Promise<ManagerCustomerDetail>,
  getUserPets: (uid: number) =>
    backendRequest(`/maintain/api/users/${uid}/pets`, {}, true) as Promise<
      ManagerPetSummary[]
    >,
  getUserAppointments: (uid: number, page: number) =>
    backendRequest(
      `/maintain/api/users/${uid}/appointments?page=${page}&size=20`,
      {},
      true,
    ) as Promise<CustomerAppointmentPage>,
  createUser: (input: CustomerContact & { requestId: string }) =>
    backendRequest(
      '/maintain/api/users',
      jsonBody('POST', input),
      true,
    ) as Promise<ManagerCustomerDetail>,
  updateUser: (uid: number, input: CustomerContact & { version: string }) =>
    backendRequest(
      `/maintain/api/users/${uid}`,
      jsonBody('PUT', input),
      true,
    ) as Promise<ManagerCustomerDetail>,
  archiveUser: (uid: number) =>
    backendRequest(`/maintain/api/users/${uid}`, { method: 'DELETE' }, true),
  listAppointments: () => appointmentApi.list(true),
  updateAppointmentStatus: async (
    aid: number,
    status: Appointment['status'],
  ) => {
    const item = (await appointmentApi.list(true)).find(row => row.aid === aid);
    if (!item) throw new Error('Không tìm thấy lịch hẹn.');
    return appointmentApi.status(item, status, item.groomerId);
  },
  listFeedback: async (page = 0): Promise<FeedbackPage> => {
    const data: FeedbackPage | Review[] = await backendRequest(
      `/maintain/api/feedback?page=${page}&paged=true`,
      {},
      true,
    );
    return Array.isArray(data)
      ? { items: data, page, hasNext: data.length === 25 }
      : data;
  },
  replyFeedback: (id: number, reply: string) =>
    backendRequest(
      `/maintain/api/feedback/${id}/reply`,
      jsonBody('PUT', { reply }),
      true,
    ) as Promise<Review>,
};
