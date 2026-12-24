import { onValue, ref } from 'firebase/database';
import { getFirebase } from './firebaseService';

// Keep a snapshot only while at least one screen is listening in this session.
export function collectionObserver<T extends { id: string }>(
  pathFor: (uid: string) => string,
) {
  type Listener = {
    next: (items: T[]) => void;
    fail: (error: unknown) => void;
  };
  type Stream = {
    uid: string;
    listeners: Set<Listener>;
    items?: T[];
    stop?: () => void;
  };
  let current: Stream | undefined;

  function close(stream: Stream) {
    if (current === stream) current = undefined;
    stream.stop?.();
    stream.listeners.clear();
    stream.items = undefined;
  }

  return (next: Listener['next'], fail: Listener['fail']) => {
    const { auth, database } = getFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Vui lòng đăng nhập lại.');
    if (current && current.uid !== uid) close(current);
    const stream: Stream = current ?? { uid, listeners: new Set() };
    const listener = { next, fail };
    stream.listeners.add(listener);
    if (!current) {
      current = stream;
      try {
        stream.stop = onValue(
          ref(database, pathFor(uid)),
          snapshot => {
            if (current !== stream || auth.currentUser?.uid !== uid) return;
            const previous = new Map(
              stream.items?.map(item => [item.id, item]),
            );
            const items: T[] = [];
            snapshot.forEach(child => {
              const item = { ...child.val(), id: child.key! };
              const old = previous.get(item.id);
              items.push(
                old && JSON.stringify(old) === JSON.stringify(item)
                  ? old
                  : item,
              );
            });
            stream.items = items;
            stream.listeners.forEach(sub => sub.next(items));
          },
          reason => {
            const subscribers = [...stream.listeners];
            close(stream);
            subscribers.forEach(sub => sub.fail(reason));
          },
        );
      } catch (reason) {
        close(stream);
        throw reason;
      }
    } else if (stream.items) next(stream.items);
    return () => {
      if (stream.listeners.delete(listener) && !stream.listeners.size)
        close(stream);
    };
  };
}
