import {
  onValue,
  push,
  ref,
  get,
  runTransaction,
  set,
} from 'firebase/database';
import { getFirebase } from './firebaseService';
import { validatePet } from '../utils/validators';
import { isPermissionDenied } from '../utils/errors';

export type PetDraft = {
  name: string;
  species: string;
  breed: string;
  age: string;
  size: string;
  gender: string;
  notes: string;
  imageURL: string;
};
export type Pet = Omit<PetDraft, 'age'> & {
  id: string;
  ownerId: string;
  age: number;
};
function owner() {
  const { auth, database } = getFirebase();
  if (!auth.currentUser) {
    throw new Error('Vui lòng đăng nhập lại.');
  }
  return { uid: auth.currentUser.uid, database };
}
export function observePets(
  next: (items: Pet[]) => void,
  fail: (error: unknown) => void,
) {
  const { uid, database } = owner();
  return onValue(
    ref(database, `pets/${uid}`),
    snapshot => {
      const items: Pet[] = [];
      snapshot.forEach(child => {
        items.push({ ...child.val(), id: child.key! });
      });
      next(items);
    },
    fail,
  );
}
export async function savePet(draft: PetDraft, original?: Pet) {
  const errors = validatePet(draft);
  if (Object.keys(errors).length) {
    throw new Error(Object.values(errors)[0]);
  }
  const { uid, database } = owner();
  const target = original
    ? ref(database, `pets/${uid}/${original.id}`)
    : push(ref(database, `pets/${uid}`));
  const value = {
    ownerId: uid,
    name: draft.name.trim(),
    species: draft.species,
    breed: draft.breed.trim(),
    notes: draft.notes.trim(),
    age: Number(draft.age),
    size: draft.size,
    gender: draft.gender,
    imageURL: draft.imageURL,
  };
  if (original) await changePet(original, value);
  else await set(target, value);
  return { ...value, id: target.key! };
}
// Compare the form's original snapshot so existing RTDB records need no migration.
async function changePet(original: Pet, next: Omit<Pet, 'id'> | null) {
  const { uid, database } = owner();
  if (original.ownerId !== uid || !/^[a-zA-Z0-9_-]+$/.test(original.id))
    throw new Error('Hồ sơ không thuộc tài khoản hiện tại.');
  const { id, ...expected } = original;
  const target = ref(database, `pets/${uid}/${id}`);
  const stale = 'Hồ sơ đã thay đổi hoặc đã bị xóa. Hãy mở lại danh sách.';
  // Keep the server snapshot cached for the initial transaction callback.
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let stop: (() => void) | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timeout = setTimeout(
        () =>
          reject(
            new Error('Không thể tải hồ sơ. Kiểm tra kết nối và thử lại.'),
          ),
        15000,
      );
      stop = onValue(
        target,
        snapshot => {
          if (snapshot.exists()) resolve();
          else reject(new Error(stale));
        },
        reject,
      );
    });
    if (owner().uid !== uid) throw new Error('Tài khoản đã thay đổi.');
    const result = await runTransaction(
      target,
      current => {
        if (
          !current ||
          Object.entries(expected).some(
            ([key, value]) => current[key] !== value,
          )
        )
          return;
        return next;
      },
      { applyLocally: false },
    );
    if (!result.committed) throw new Error(stale);
  } finally {
    clearTimeout(timeout);
    stop?.();
  }
}
export async function deletePet(original: Pet) {
  const { uid, database } = owner();
  try {
    await changePet(original, null);
  } catch (error) {
    if (isPermissionDenied(error) && owner().uid === uid) {
      const guard = await get(
        ref(database, `petBookings/${uid}/${original.id}`),
      );
      if (guard.exists())
        throw new Error(
          'Thú cưng đang có lịch hoặc đang chờ đồng bộ. Hãy kiểm tra Lịch hẹn.',
        );
    }
    throw error;
  }
}
