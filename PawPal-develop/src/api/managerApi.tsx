import { backendRequest, backendRequestText, jsonBody } from './backendSession';
import { appointmentApi, Appointment } from './appointmentApi';
export type ReportPeriod = '7' | '30' | 'all';
export type UserSummary = {
  uid: number;
  username: string;
  firebaseUid?: string | null;
  name?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  address?: string | null;
  imageURL?: string | null;
  role: 'customer' | 'manager';
};
export type ReportSummary = {
  totalAppointments: number;
  revenue: number;
  collected?: number;
  statusCounts: Record<string, number>;
  serviceCounts: Record<string, number>;
  daily: { date: string; appointments: number; revenue: number }[];
  customerCount?: number;
  petCount?: number;
  pendingAppointments?: number;
};
export type ReportData = ReportSummary & { appointments: Appointment[] };
export async function getReportData(_year = new Date().getFullYear()) {
  const data = await managerApi.getReports('all');
  return { ...data, annual: [], quarterly: [] };
}
export const managerApi = {
  getDashboard: (period: ReportPeriod = '7') =>
    backendRequest(
      `/maintain/api/dashboard?period=${period}&summary=true`,
      {},
      true,
    ) as Promise<ReportSummary>,
  getReportSummary: (period: ReportPeriod = '7') =>
    backendRequest(
      `/maintain/api/reports?period=${encodeURIComponent(period)}&summary=true`,
      {},
      true,
    ) as Promise<ReportSummary>,
  getReportCsv: (period: ReportPeriod = '7') =>
    backendRequestText(
      `/maintain/api/reports.csv?period=${encodeURIComponent(period)}`,
    ),
  getReports: (period: ReportPeriod = '7') =>
    backendRequest(
      `/maintain/api/reports?period=${period}`,
      {},
      true,
    ) as Promise<ReportData>,
  listUsers: () =>
    backendRequest('/maintain/api/users', {}, true) as Promise<UserSummary[]>,
  searchUsers: (q: string) =>
    backendRequest(
      `/maintain/api/users?q=${encodeURIComponent(q)}`,
      {},
      true,
    ) as Promise<UserSummary[]>,
  getUserDetail: async (uid: number) => {
    const user = (await managerApi.listUsers()).find(
      item => item.uid === Number(uid),
    );
    if (!user) throw new Error('Không tìm thấy khách hàng.');
    return user;
  },
  listAppointments: () => appointmentApi.list(true),
  updateAppointmentStatus: async (
    aid: number,
    status: Appointment['status'],
  ) => {
    const item = (await appointmentApi.list(true)).find(row => row.aid === aid);
    if (!item) throw new Error('Không tìm thấy lịch hẹn.');
    return appointmentApi.status(item, status, item.groomerId);
  },
  listFeedback: (page = 0) =>
    backendRequest(`/maintain/api/feedback?page=${page}`, {}, true) as Promise<
      import('./appointmentApi').Review[]
    >,
  replyFeedback: (id: number, reply: string) =>
    backendRequest(
      `/maintain/api/feedback/${id}/reply`,
      jsonBody('PUT', { reply }),
      true,
    ),
};
