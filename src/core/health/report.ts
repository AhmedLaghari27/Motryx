import { toCsv } from './csv';
import type { DtcSummary } from './dtcHistory';
import { kindLabel, LIMITS, type DueItem, type LatestOdometer } from './maintenance';
import { MIN_SESSIONS, summarizeTrend, type Trend } from './trends';
import type { DiagnosticRead, MaintenanceRecord, SessionSensorStat } from './types';

export type ReportSection = { title: string; lines: string[] };

/** The words and numbers a screen or export uses, supplied by the caller so units follow the setting. */
export type Format = {
  date: (ms: number) => string;
  distanceKm: (km: number) => string;
  sensorLabel: (sensorId: string) => string;
  sensorValue: (sensorId: string, canonical: number) => string;
};

export type ReportInput = {
  vehicleName: string;
  generatedAt: number;
  today: string;
  includeSimulated: boolean;
  codes: DtcSummary;
  records: readonly MaintenanceRecord[];
  due: readonly DueItem[];
  odometer: LatestOdometer | null;
  trends: readonly Trend[];
};

export const CAVEATS: readonly string[] = [
  'This is a summary of what Motryx saved. It is not a diagnosis and does not say a car is healthy or faulty.',
  'A fault code is the car reporting a condition. It does not name the broken part. A workshop can find the cause.',
  'Readings are only as complete as what the car answered. A code that is not listed may simply not have been asked for or answered.',
  'Sensor averages change with weather, trip length, load and driving style. Small differences are normal.',
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function codeSection(codes: DtcSummary, f: Format): ReportSection {
  const lines: string[] = [];
  if (codes.readCount === 0) {
    lines.push('No code readings are saved for this vehicle yet. Read codes in Diagnostics and Motryx keeps a record.');
    return { title: 'Fault codes', lines };
  }
  lines.push(
    `${plural(codes.readCount, 'reading', 'readings')} saved, from ${f.date(codes.firstRead as number)} to ${f.date(codes.lastRead as number)}.`,
  );
  if (codes.codes.length === 0) {
    lines.push('No codes were listed in the saved readings.');
    return { title: 'Fault codes', lines };
  }
  for (const c of codes.codes) {
    const when =
      c.daysSeen >= 2
        ? `seen on ${c.daysSeen} separate days (first ${f.date(c.firstSeen)}, last ${f.date(c.lastSeen)})`
        : c.timesSeen >= 2
          ? `seen in ${c.timesSeen} readings on ${f.date(c.firstSeen)}`
          : `seen once, on ${f.date(c.firstSeen)}`;
    const now =
      c.absentInLatest === false
        ? 'Still listed in the latest reading.'
        : c.absentInLatest === true
          ? 'Not listed in the latest reading.'
          : 'The latest reading did not answer for the list it was in.';
    lines.push(`${c.code}: ${when}. ${now}`);
  }
  return { title: 'Fault codes', lines };
}

export function maintenanceSection(
  records: readonly MaintenanceRecord[],
  due: readonly DueItem[],
  odometer: LatestOdometer | null,
  f: Format,
): ReportSection {
  const lines: string[] = [];
  if (records.length === 0) {
    lines.push('No maintenance records yet. Add the work you have done to keep track of it here.');
    return { title: 'Maintenance', lines };
  }
  lines.push(
    odometer
      ? `Last odometer you entered: ${f.distanceKm(odometer.km)} on ${odometer.on}. Motryx does not read the odometer.`
      : 'You have not entered an odometer reading yet.',
  );
  for (const d of due) {
    if (d.status === 'later') continue;
    const parts: string[] = [];
    if (d.byDate) {
      parts.push(
        d.byDate.daysLeft < 0
          ? `was due on ${d.byDate.dueOn} (${plural(-d.byDate.daysLeft, 'day', 'days')} ago)`
          : d.byDate.daysLeft === 0
            ? 'is due today'
            : `due on ${d.byDate.dueOn} (in ${plural(d.byDate.daysLeft, 'day', 'days')})`,
      );
    }
    if (d.byDistance) {
      parts.push(
        d.byDistance.kmLeft <= 0
          ? `distance reminder at ${f.distanceKm(d.byDistance.dueKm)}, which your last odometer entry has passed`
          : `distance reminder at ${f.distanceKm(d.byDistance.dueKm)}, about ${f.distanceKm(d.byDistance.kmLeft)} after your last odometer entry`,
      );
    }
    lines.push(`${d.status === 'overdue' ? 'Overdue' : 'Coming up'}: ${d.record.title} ${parts.join('; ')}.`);
  }
  if (due.some(d => d.record.nextDueKm !== null && d.byDistance === null)) lines.push('Distance reminders cannot be assessed until you enter an odometer reading.');
  if (!due.some((d) => d.status !== 'later') && !due.some(d => d.record.nextDueKm !== null && d.byDistance === null)) lines.push(`Nothing is overdue or due within the next ${LIMITS.dueSoonDays} days by your own reminders.`);
  const recent = records.slice(0, 5).map((r) => `${r.doneOn}: ${r.title}${r.odometerKm !== null ? ` at ${f.distanceKm(r.odometerKm)}` : ''}`);
  lines.push(`Most recent work: ${recent.join('; ')}.`);
  return { title: 'Maintenance', lines };
}

/** One plain sentence for a sensor's trend. Never says a value is good or bad. */
export function trendLine(trend: Trend, f: Format): string {
  const s = summarizeTrend(trend);
  const label = f.sensorLabel(trend.sensorId);
  const latest = f.sensorValue(trend.sensorId, s.latestAvg);
  if (s.verdict === 'not-enough' || s.baselineAvg === null) {
    return `${label}: ${plural(s.sessions, 'session', 'sessions')} so far. At least ${MIN_SESSIONS} are needed before Motryx compares them.`;
  }
  const baseline = f.sensorValue(trend.sensorId, s.baselineAvg);
  return s.verdict === 'steady'
    ? `${label}: latest session average ${latest} is in line with earlier sessions (average ${baseline}).`
    : `${label}: latest session average ${latest} is ${s.verdict} than earlier sessions (average ${baseline}).`;
}

export const TREND_NOTE =
  'A session average includes warm-up, idling and stops. "Higher" or "lower" only means different from your own earlier sessions.';

export function trendSection(trends: readonly Trend[], f: Format): ReportSection {
  if (trends.length === 0) {
    return { title: 'Sensor trends', lines: ['Trends appear after you record at least two sessions for this vehicle with the same sensor.'] };
  }
  return { title: 'Sensor trends', lines: [...trends.map((t) => trendLine(t, f)), TREND_NOTE] };
}

export function buildReport(input: ReportInput, f: Format): ReportSection[] {
  return [
    codeSection(input.codes, f),
    maintenanceSection(input.records, input.due, input.odometer, f),
    trendSection(input.trends, f),
    { title: 'Please note', lines: [...CAVEATS] },
  ];
}

/** The report as plain text for sharing. */
export function renderReportText(input: ReportInput, f: Format): string {
  const header = [
    `Motryx vehicle report: ${input.vehicleName}`,
    `Created ${f.date(input.generatedAt)}`,
    input.includeSimulated ? 'Includes simulator data, which is not from a real car.' : null,
  ].filter((l): l is string => l !== null);
  const body = buildReport(input, f).flatMap((s) => ['', s.title.toUpperCase(), ...s.lines.map((l) => `- ${l}`)]);
  return [...header, ...body].join('\n');
}

// ---- CSV exports ------------------------------------------------------------------------------

export function dtcCsv(reads: readonly DiagnosticRead[], f: Format): string {
  const rows = reads.flatMap((r) =>
    r.findings.length === 0
      ? [[f.date(r.readAt), r.vehicleName, '', '', r.simulated ? 'yes' : 'no', answeredText(r)]]
      : r.findings.map((x) => [f.date(r.readAt), r.vehicleName, x.code, x.list, r.simulated ? 'yes' : 'no', answeredText(r)]),
  );
  return toCsv(['read_on', 'vehicle', 'code', 'list', 'simulated', 'lists_answered'], rows);
}

const answeredText = (r: DiagnosticRead) => (['stored', 'pending', 'permanent'] as const).filter((l) => r.answered[l]).join(' ') || 'none';

export function maintenanceCsv(records: readonly MaintenanceRecord[], vehicleName: string): string {
  return toCsv(
    ['vehicle', 'type', 'title', 'done_on', 'odometer_km', 'notes', 'next_due_on', 'next_due_km'],
    records.map((r) => [vehicleName, kindLabel(r.kind), r.title, r.doneOn, r.odometerKm, r.notes, r.nextDueOn, r.nextDueKm]),
  );
}

/** Per-session sensor averages in the sensor's own unit, as recorded. */
export function trendsCsv(stats: readonly SessionSensorStat[], vehicleName: string, f: Format, unitOf: (sensorId: string) => string): string {
  return toCsv(
    ['vehicle', 'session_started', 'sensor', 'unit', 'samples', 'average', 'minimum', 'maximum', 'simulated'],
    stats.map((s) => [vehicleName, f.date(s.startedAt), f.sensorLabel(s.sensorId), unitOf(s.sensorId), s.count, round(s.avg), round(s.min), round(s.max), s.simulated ? 'yes' : 'no']),
  );
}

const round = (n: number) => Math.round(n * 1000) / 1000;
