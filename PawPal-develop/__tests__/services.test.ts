import { get, onValue, ref, runTransaction, set } from 'firebase/database';
import { deletePet, observePets, savePet } from '../src/services/petService';
import { observeServices, saveService } from '../src/services/serviceService';
import { cloudinaryConfig } from '../src/services/firebaseConfig';
import { thumbnailUrl } from '../src/components/Thumbnail';
import { uploadImage } from '../src/services/uploadService';

let mockUid = 'alice';
jest.mock('../src/services/firebaseService', () => ({
  getFirebase: () => ({
    auth: { currentUser: { uid: mockUid } },
    database: {},
  }),
}));
jest.mock('firebase/database', () => ({
  get: jest.fn(),
  onValue: jest.fn(),
  ref: jest.fn((_db, path) => ({ key: 'p1', path })),
  push: jest.fn(value => ({ ...value, key: 'p1' })),
  set: jest.fn(),
  runTransaction: jest.fn(),
}));
const pet = {
  name: ' Bơ ',
  species: 'Chó',
  breed: '',
  age: '2',
  size: 'Vừa',
  gender: 'Cái',
  notes: '',
  imageURL: '',
};
const service = {
  name: 'Tắm',
  category: 'Tắm',
  description: '',
  price: '180000',
  duration: '60',
  imageURL: '',
  active: true,
};
beforeEach(() => {
  mockUid = 'alice';
  jest.clearAllMocks();
});
test('scopes pet CRUD to the authenticated user, ignoring injected owner and id', async () => {
  const saved = await savePet({
    ...pet,
    ownerId: 'bob',
    id: 'forged',
  } as typeof pet);
  expect(ref).toHaveBeenCalledWith({}, 'pets/alice');
  expect(set).toHaveBeenCalledWith(expect.anything(), {
    ...pet,
    name: 'Bơ',
    age: 2,
    ownerId: 'alice',
  });
  await expect(deletePet({ ...saved, ownerId: 'bob' })).rejects.toThrow(
    'tài khoản',
  );
  expect(runTransaction).not.toHaveBeenCalled();
});
test.each([observePets, observeServices])(
  'shares only live subscriptions and reuses unchanged rows',
  observe => {
    const stop = jest.fn();
    (onValue as jest.Mock).mockReturnValue(stop);
    const left = jest.fn(),
      right = jest.fn();
    const off = observe(left, jest.fn());
    const emit = (name: string) =>
      (onValue as jest.Mock).mock.calls[0][1]([
        { key: 'a', val: () => ({ name }) },
        { key: 'b', val: () => ({ name: 'stable' }) },
      ]);
    emit('A');
    const detach = observe(right, jest.fn());
    expect(onValue).toHaveBeenCalledTimes(1);
    expect(right.mock.calls[0][0]).toBe(left.mock.calls[0][0]);
    off();
    expect(stop).not.toHaveBeenCalled();
    emit('B');
    expect(left).toHaveBeenCalledTimes(1);
    expect(right.mock.calls[1][0][0].name).toBe('B');
    expect(right.mock.calls[1][0][1]).toBe(right.mock.calls[0][0][1]);
    detach();
    expect(stop).toHaveBeenCalledTimes(1);
    const fresh = jest.fn();
    const end = observe(fresh, jest.fn());
    expect(fresh).not.toHaveBeenCalled();
    expect(onValue).toHaveBeenCalledTimes(2);
    end();
  },
);
test('drops cached pets on account change and evicts failed streams', () => {
  const stop = jest.fn(),
    fail = jest.fn(),
    next = jest.fn();
  (onValue as jest.Mock).mockReturnValue(stop);
  const unsubscribe = observePets(jest.fn(), fail);
  const calls = (onValue as jest.Mock).mock.calls;
  calls[0][1]([{ key: 'a', val: () => pet }]);
  mockUid = 'bob';
  const off = observePets(next, fail);
  expect(stop).toHaveBeenCalledTimes(1);
  calls[0][1]([]);
  expect(next).not.toHaveBeenCalled();
  calls[1][2](new Error('denied'));
  expect(fail).toHaveBeenCalledTimes(1);
  const retry = observePets(next, fail);
  expect(onValue).toHaveBeenCalledTimes(3);
  unsubscribe();
  off();
  retry();
  expect(stop).toHaveBeenCalledTimes(3);
});
test('rejects a stale service editor before starting a transaction', async () => {
  (get as jest.Mock).mockResolvedValue({
    exists: () => true,
    val: () => ({ revision: 3 }),
  });
  await expect(
    saveService(service, {
      ...service,
      id: 's1',
      price: 180000,
      duration: 60,
      revision: 2,
    }),
  ).rejects.toThrow('vừa thay đổi');
  expect(runTransaction).not.toHaveBeenCalled();
});
test('rechecks revision when a competing change arrives during the transaction', async () => {
  (get as jest.Mock).mockResolvedValue({
    exists: () => true,
    val: () => ({ revision: 2 }),
  });
  (runTransaction as jest.Mock).mockImplementation(async (_target, update) => {
    expect(update({ ...service, revision: 2 })).toEqual({
      ...service,
      price: 180000,
      duration: 60,
      revision: 3,
    });
    expect(update(null)).toEqual({
      ...service,
      price: 180000,
      duration: 60,
      revision: 3,
    });
    expect(update({ ...service, revision: 3 })).toBeUndefined();
    return { committed: false };
  });
  await expect(
    saveService(service, {
      ...service,
      id: 's1',
      price: 180000,
      duration: 60,
      revision: 2,
    }),
  ).rejects.toThrow('vừa thay đổi');
});
describe('unsigned image upload', () => {
  const runtime = globalThis as typeof globalThis & {
    FormData: typeof FormData;
  };
  const originalFetch = globalThis.fetch;
  const originalForm = runtime.FormData;
  let fields: [string, unknown][];
  beforeEach(() => {
    cloudinaryConfig.cloudName = 'test-cloud';
    cloudinaryConfig.unsignedPreset = 'test-preset';
    fields = [];
    runtime.FormData = class {
      append(key: string, value: unknown) {
        fields.push([key, value]);
      }
    } as unknown as typeof FormData;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/p.jpg',
      }),
    });
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    runtime.FormData = originalForm;
    cloudinaryConfig.cloudName = '';
    cloudinaryConfig.unsignedPreset = '';
  });
  test('sends only file and unsigned preset, never an API secret', async () => {
    const image = {
      uri: 'file:///photo.jpg',
      name: 'photo.jpg',
      type: 'image/jpeg',
      size: 100,
    };
    await expect(uploadImage(image)).resolves.toMatch(
      /^https:\/\/res.cloudinary.com\//,
    );
    expect(fields).toEqual([
      ['file', image],
      ['upload_preset', 'test-preset'],
    ]);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.cloudinary.com/v1_1/test-cloud/image/upload',
      expect.objectContaining({ method: 'POST' }),
    );
  });
  test('rejects an image from a different cloud account', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/other/image/upload/p.jpg',
      }),
    });
    await expect(
      uploadImage({
        uri: 'file:///p.jpg',
        name: 'p.jpg',
        type: 'image/jpeg',
        size: 100,
      }),
    ).rejects.toThrow('Không thể tải ảnh');
  });
  test('rejects oversized files before a network call', async () => {
    await expect(
      uploadImage({
        uri: 'file:///p.jpg',
        name: 'p.jpg',
        type: 'image/jpeg',
        size: 6 * 1024 * 1024,
      }),
    ).rejects.toThrow('5 MB');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  test('rejects failed Cloudinary responses', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'bad preset' }),
    });
    await expect(
      uploadImage({
        uri: 'file:///p.jpg',
        name: 'p.jpg',
        type: 'image/jpeg',
        size: 100,
      }),
    ).rejects.toThrow('Không thể tải ảnh');
  });
});

test('editing a service preserves its package membership', async () => {
  (get as jest.Mock).mockResolvedValue({
    exists: () => true,
    val: () => ({ revision: 2 }),
  });
  (runTransaction as jest.Mock).mockImplementation(async (_ref, change) => {
    const updated = change({ revision: 2 });
    expect(updated.packageItems).toEqual({ bath: true });
    return { committed: true };
  });
  await saveService(service, {
    ...service,
    id: 'pkg',
    price: 180000,
    duration: 60,
    revision: 2,
    packageItems: { bath: true },
  });
});

test('thumbnails have stable cache URLs and do not rewrite signed or transformed images', () => {
  const root = 'https://res.cloudinary.com/pawpal/image/upload/';
  const photo = 'v123/pets/bo.jpg';
  const small = thumbnailUrl(root + photo, 320);
  expect(small).toBe(root + 'c_limit,w_320,h_320,q_auto/' + photo);
  for (const url of [
    small,
    root + 's--sig--/' + photo,
    root + photo + '?sig=abc',
    'file:///a.jpg',
    'https://example.com/v123/a.jpg',
  ]) {
    expect(thumbnailUrl(url, 180)).toBe(url);
  }
});
