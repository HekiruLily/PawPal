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
export type NotificationPage = {
  items: Notification[];
  nextBefore: number | null;
};

async function page(before?: number): Promise<NotificationPage> {
  const result = (await backendRequest(
    '/customer/api/notifications?limit=20' +
      (before == null ? '' : '&before=' + before),
  )) as NotificationPage | Notification[];
  // Older servers return the complete list.
  return Array.isArray(result) ? { items: result, nextBefore: null } : result;
}

export const notificationApi = {
  list: () => page(),
  page,
  open: async (item: Notification) => {
    const appointment: Appointment | null = item.appointmentId
      ? await backendRequest(
          `/Appointment/api/appointments/${item.appointmentId}`,
        )
      : null;
    if (item.appointmentId && !appointment)
      throw new Error('Lịch hẹn không còn khả dụng.');
    const notice = item.readAt
      ? item
      : ((await backendRequest(`/customer/api/notifications/${item.id}/read`, {
          method: 'POST',
        })) as Notification);
    return { appointment, notice };
  },
};
