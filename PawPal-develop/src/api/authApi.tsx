export {
  login,
  loginWithGoogle,
  register,
  logout,
  resetPassword,
  observeAuth,
} from '../services/authService';
export {
  configureAuthStorage,
  isFirebaseConfigured,
} from '../services/firebaseService';
export { googleWebClientId } from '../services/firebaseConfig';
export type { AuthUser } from '../services/authService';
