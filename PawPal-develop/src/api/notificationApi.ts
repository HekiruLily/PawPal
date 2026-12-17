import { backendRequest } from './backendSession';
import type { Appointment, AppointmentStatus } from './appointmentApi';
export type Notification = {
  id: number;
  appointmentId?: number;
  status?: AppointmentStatus;
  title?: string;
  message: string;
  readAt?: string;
};
export const notificationApi = {
  list: () =>
    backendRequest('/customer/api/notifications') as Promise<Notification[]>,
  open: async (item: Notification) => {
    const appointment: Appointment | null = item.appointmentId
      ? await backendRequest(`/Appointment/api/appointments/${item.appointmentId}`)
      : null;
    if (item.appointmentId && !appointment)
      throw new Error('Lịch hẹn không còn khả dụng.');
    if (!item.readAt)
      await backendRequest(`/customer/api/notifications/${item.id}/read`, {
        method: 'POST',
      });
    return appointment || null;
  },
};
