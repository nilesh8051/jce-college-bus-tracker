import { FeedbackEntry } from '@jce/common-services';
import {
  limitToLast,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  update,
} from 'firebase/database';
import { getFirebaseDb } from './client';

export async function submitStudentFeedback(input: {
  uid: string;
  name: string;
  email?: string;
  usn?: string;
  busId?: string;
  category: FeedbackEntry['category'];
  message: string;
}): Promise<string> {
  const db = getFirebaseDb();
  const listRef = ref(db, 'feedback');
  const itemRef = push(listRef);
  const now = Date.now();
  const entry: Omit<FeedbackEntry, 'id'> = {
    uid: input.uid,
    name: input.name.trim() || 'Student',
    email: input.email || '',
    usn: input.usn || '',
    busId: input.busId || '',
    category: input.category,
    message: input.message.trim(),
    status: 'open',
    createdAt: now,
  };
  await update(itemRef, entry);
  return itemRef.key || `fb_${now}`;
}

export function subscribeToAllFeedback(
  onData: (items: FeedbackEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getFirebaseDb();
  const q = query(ref(db, 'feedback'), orderByChild('createdAt'), limitToLast(60));
  return onValue(
    q,
    (snap) => {
      const raw = snap.val() as Record<string, Omit<FeedbackEntry, 'id'>> | null;
      if (!raw) {
        onData([]);
        return;
      }
      const items = Object.keys(raw)
        .map((id) => ({ ...raw[id], id }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function resolveFeedbackEntry(
  feedbackId: string,
  adminUid: string
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `feedback/${feedbackId}`), {
    status: 'resolved',
    resolvedBy: adminUid,
    resolvedAt: Date.now(),
  });
}
