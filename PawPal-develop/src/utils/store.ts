import type { Store } from '../api/storeApi';
import { storeDate } from './appointments';

export const week = [
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
  'Chủ nhật',
]
  .map((label, index) => ({ label, day: index + 1 }))
  .sort((a, b) => (a.day % 7) - (b.day % 7));
export function hoursFor(store: Store, date: string) {
  const day = new Date(date + 'T00:00:00Z').getUTCDay() || 7;
  if (!store.active || store.closures[date]) return undefined;
  return store.hours[day];
}
export function storeStatus(store: Store, now = new Date()) {
  if (!store.active) return 'Tạm ngưng nhận lịch';
  const range = hoursFor(store, storeDate(now));
  if (!range) return 'Hôm nay nghỉ';
  const [open, end] = range.split('-');
  const time = new Date(now.getTime() + 7 * 3600000)
    .toISOString()
    .slice(11, 16);
  return (
    (time >= open && time < end ? 'Đang mở cửa' : 'Ngoài giờ') +
    ' · ' +
    open +
    ' – ' +
    end
  );
}
export function closures(store: Store, now = new Date()) {
  const today = storeDate(now);
  return Object.keys(store.closures)
    .filter(d => d >= today)
    .sort();
}
