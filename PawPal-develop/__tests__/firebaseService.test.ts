const mockApp = { name: 'pawpal' };
const mockAuth = {};
const mockDatabase = {};
const mockGetApps = jest.fn();
const mockInitializeApp = jest.fn(() => mockApp);
const mockInitializeAuth = jest.fn();
const mockGetAuth = jest.fn(() => mockAuth);
const storage = {
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
};

jest.mock('firebase/app', () => ({
  getApps: mockGetApps,
  initializeApp: mockInitializeApp,
}));
jest.mock('firebase/auth', () => ({
  getAuth: mockGetAuth,
  getReactNativePersistence: () => class Persistence {},
  initializeAuth: mockInitializeAuth,
}));
jest.mock('firebase/database', () => ({
  getDatabase: () => mockDatabase,
}));

function loadFirebaseService() {
  let service!: typeof import('../src/services/firebaseService');
  jest.isolateModules(() => {
    service = require('../src/services/firebaseService');
  });
  service.configureAuthStorage(storage);
  return service;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetApps.mockReset().mockReturnValue([]);
  mockInitializeAuth.mockReset();
});

test('reuses the initialized Auth instance when the service module reloads', () => {
  mockGetApps.mockReturnValueOnce([]).mockReturnValue([mockApp]);
  mockInitializeAuth
    .mockReturnValueOnce(mockAuth)
    .mockImplementationOnce(() => {
      throw Object.assign(new Error('Already initialized'), {
        code: 'auth/already-initialized',
      });
    });

  expect(loadFirebaseService().getFirebase().auth).toBe(mockAuth);
  expect(mockGetAuth).not.toHaveBeenCalled();

  const reloaded = loadFirebaseService();
  const clients = reloaded.getFirebase();
  expect(clients.auth).toBe(mockAuth);
  expect(reloaded.getFirebase()).toBe(clients);
  expect(mockInitializeApp).toHaveBeenCalledTimes(1);
  expect(mockGetAuth).toHaveBeenCalledTimes(1);
  expect(mockGetAuth).toHaveBeenCalledWith(mockApp);
});

test('surfaces other Auth initialization errors', () => {
  const error = Object.assign(new Error('Invalid configuration'), {
    code: 'auth/invalid-api-key',
  });
  mockInitializeAuth.mockImplementation(() => {
    throw error;
  });

  expect(() => loadFirebaseService().getFirebase()).toThrow(error);
  expect(mockGetAuth).not.toHaveBeenCalled();
});
