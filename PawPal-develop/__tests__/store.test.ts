import { hoursFor, storeStatus } from '../src/utils/store';
const store = {
  version: 0,
  name: 'PawPal',
  phone: '',
  address: '',
  email: '',
  description: '',
  imageUrl: '',
  active: true,
  hours: { 7: '08:00-18:00' },
  closures: {},
};
it('uses Vietnam time and excludes the closing minute on Sunday', () => {
  expect(storeStatus(store, new Date('2026-12-20T01:00:00Z'))).toContain(
    'Đang mở cửa',
  );
  expect(storeStatus(store, new Date('2026-12-20T11:00:00Z'))).toContain(
    'Ngoài giờ',
  );
  expect(hoursFor(store, '2026-12-21')).toBeUndefined();
});
it('applies closures and the pause before weekly hours', () => {
  const date = '2026-12-20';
  expect(hoursFor({ ...store, active: false }, date)).toBeUndefined();
  expect(
    hoursFor({ ...store, closures: { [date]: 'Nghỉ lễ' } }, date),
  ).toBeUndefined();
});
