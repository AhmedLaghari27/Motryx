import type { EndReason, Session } from '@/types/session';
import { formatDuration } from '@/utils/duration';

const END_TEXT: Record<EndReason, string> = {
  stopped: 'Stopped by you',
  disconnected: 'Ended when the adapter disconnected',
  interrupted: 'Cut short when the app closed',
  limit: 'Ended at the size limit',
  error: 'Ended because saving failed',
};

export const endText = (reason: EndReason | null): string => (reason ? END_TEXT[reason] : 'Still recording');

export function sessionDuration(session: Session): string {
  return session.endedAt === null ? 'In progress' : formatDuration(session.endedAt - session.startedAt);
}

export function sessionTitle(session: Session): string {
  return new Date(session.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
