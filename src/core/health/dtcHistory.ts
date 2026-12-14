import type { DiagnosticReport } from '@/core/obd/diagnostics/session';
import { DTC_LISTS, type DiagnosticRead, type DtcFinding, type DtcList } from './types';

/**
 * What to save from one reading. A list the car did not answer is recorded as not answered, never
 * as empty, so silence is never turned into "no codes".
 */
export function readFromReport(
  report: DiagnosticReport,
  context: { id: string; vehicleId: string; vehicleName: string | null; readAt: number; simulated: boolean },
): DiagnosticRead {
  const answered = { stored: false, pending: false, permanent: false } as Record<DtcList, boolean>;
  const findings: DtcFinding[] = [];
  const seen = new Set<string>();
  for (const list of DTC_LISTS) {
    const answer = report[list];
    if (answer.status !== 'ok') continue;
    answered[list] = true;
    for (const dtc of answer.value) {
      const key = `${list}:${dtc.code}`;
      if (seen.has(key)) continue; // two control units reporting the same code count once
      seen.add(key);
      findings.push({ code: dtc.code, list });
    }
  }
  return { ...context, answered, findings };
}

export type CodeHistory = {
  code: string;
  /** Reads that listed it */
  timesSeen: number;
  /** Separate calendar days it was seen on. Two reads in one trip are one fault, not a repeat. */
  daysSeen: number;
  firstSeen: number;
  lastSeen: number;
  lists: DtcList[];
  /**
   * In the newest read: true if a list that has held this code answered without it, false if it is
   * there, null if no list that has held it answered (so nothing can be said).
   */
  absentInLatest: boolean | null;
  /** Seen on two or more separate days */
  recurring: boolean;
};

export type DtcSummary = {
  readCount: number;
  firstRead: number | null;
  lastRead: number | null;
  codes: CodeHistory[];
};

/** Local calendar day, so "another day" means what the person means by it. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Reads in any order in; recurring codes first, then most recently seen. */
export function summarizeDtcHistory(reads: readonly DiagnosticRead[]): DtcSummary {
  const sorted = [...reads].sort((a, b) => a.readAt - b.readAt);
  const latest = sorted[sorted.length - 1] ?? null;
  const byCode = new Map<string, { times: number; days: Set<string>; first: number; last: number; lists: Set<DtcList> }>();

  for (const read of sorted) {
    const seenThisRead = new Set<string>();
    for (const f of read.findings) {
      const entry = byCode.get(f.code) ?? { times: 0, days: new Set(), first: read.readAt, last: read.readAt, lists: new Set() };
      if (!seenThisRead.has(f.code)) {
        entry.times += 1;
        seenThisRead.add(f.code);
      }
      entry.days.add(dayKey(read.readAt));
      entry.last = read.readAt;
      entry.lists.add(f.list);
      byCode.set(f.code, entry);
    }
  }

  const codes: CodeHistory[] = [...byCode.entries()].map(([code, e]) => {
    const lists = DTC_LISTS.filter((l) => e.lists.has(l));
    let absentInLatest: boolean | null = null;
    if (latest) {
      if (latest.findings.some((f) => f.code === code)) absentInLatest = false;
      else if (lists.some((l) => latest.answered[l])) absentInLatest = true;
    }
    return {
      code,
      timesSeen: e.times,
      daysSeen: e.days.size,
      firstSeen: e.first,
      lastSeen: e.last,
      lists,
      absentInLatest,
      recurring: e.days.size >= 2,
    };
  });

  codes.sort(
    (a, b) => Number(b.recurring) - Number(a.recurring) || b.lastSeen - a.lastSeen || a.code.localeCompare(b.code),
  );
  return {
    readCount: sorted.length,
    firstRead: sorted[0]?.readAt ?? null,
    lastRead: latest?.readAt ?? null,
    codes,
  };
}
