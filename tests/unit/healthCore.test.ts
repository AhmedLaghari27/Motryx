import { toCsv } from '@/core/health/csv';
import { dayKey, readFromReport, summarizeDtcHistory } from '@/core/health/dtcHistory';
import {
  dueItems,
  isValidDate,
  latestOdometer,
  todayISO,
  validateMaintenance,
  type MaintenanceInput,
} from '@/core/health/maintenance';
import {
  buildReport,
  CAVEATS,
  dtcCsv,
  maintenanceCsv,
  renderReportText,
  trendsCsv,
  type Format,
  type ReportInput,
} from '@/core/health/report';
import { buildTrends, MIN_SAMPLES, summarizeTrend, type Trend } from '@/core/health/trends';
import type { DiagnosticRead, MaintenanceRecord, SessionSensorStat } from '@/core/health/types';
import type { DiagnosticReport } from '@/core/obd/diagnostics/session';

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();

const read = (id: string, readAt: number, codes: Partial<Record<'stored' | 'pending' | 'permanent', string[]>>, answered = ['stored', 'pending', 'permanent']): DiagnosticRead => ({
  id,
  vehicleId: 'v1',
  vehicleName: 'Corolla',
  readAt,
  simulated: false,
  answered: { stored: answered.includes('stored'), pending: answered.includes('pending'), permanent: answered.includes('permanent') },
  findings: (['stored', 'pending', 'permanent'] as const).flatMap((list) => (codes[list] ?? []).map((code) => ({ code, list }))),
});

describe('saving a reading', () => {
  const report = (over: Partial<DiagnosticReport>): DiagnosticReport => ({
    readiness: { status: 'no-answer' },
    stored: { status: 'ok', value: [] },
    pending: { status: 'ok', value: [] },
    permanent: { status: 'ok', value: [] },
    freeze: { status: 'ok', value: null },
    ...over,
  });
  const ctx = { id: 'r1', vehicleId: 'v1', vehicleName: 'Corolla', readAt: 1, simulated: false };

  it('keeps the codes of each list that answered, once each', () => {
    const r = readFromReport(
      report({
        stored: { status: 'ok', value: [{ code: 'P0301', ecu: '7E8' }, { code: 'P0301', ecu: '7E9' }, { code: 'P0420', ecu: '7E8' }] },
        pending: { status: 'ok', value: [{ code: 'P0301', ecu: '7E8' }] },
      }),
      ctx,
    );
    expect(r.findings).toEqual([
      { code: 'P0301', list: 'stored' },
      { code: 'P0420', list: 'stored' },
      { code: 'P0301', list: 'pending' },
    ]);
    expect(r.answered).toEqual({ stored: true, pending: true, permanent: true });
  });

  it('records a list the car did not answer as not answered, never as empty', () => {
    const r = readFromReport(report({ permanent: { status: 'no-answer' }, pending: { status: 'unsupported' }, stored: { status: 'error' } }), ctx);
    expect(r.answered).toEqual({ stored: false, pending: false, permanent: false });
    expect(r.findings).toEqual([]);
  });
});

describe('fault code history', () => {
  it('has nothing to say with no readings', () => {
    expect(summarizeDtcHistory([])).toEqual({ readCount: 0, firstRead: null, lastRead: null, codes: [] });
  });

  it('counts separate days, not repeat reads in one trip', () => {
    const s = summarizeDtcHistory([
      read('a', at(2026, 3, 1, 9), { stored: ['P0301'] }),
      read('b', at(2026, 3, 1, 17), { stored: ['P0301'] }),
    ]);
    expect(s.codes[0]).toMatchObject({ code: 'P0301', timesSeen: 2, daysSeen: 1, recurring: false });
  });

  it('calls a code recurring when it is seen on two or more days, and lists those first', () => {
    const s = summarizeDtcHistory([
      read('a', at(2026, 3, 1), { stored: ['P0301', 'P0420'] }),
      read('b', at(2026, 3, 9), { stored: ['P0301'] }),
      read('c', at(2026, 3, 20), { stored: ['P0171'] }),
    ]);
    expect(s.readCount).toBe(3);
    expect(s.codes.map((c) => c.code)).toEqual(['P0301', 'P0171', 'P0420']);
    expect(s.codes[0]).toMatchObject({ daysSeen: 2, recurring: true, firstSeen: at(2026, 3, 1), lastSeen: at(2026, 3, 9) });
  });

  it('says absent only when a list that held the code answered without it', () => {
    const gone = summarizeDtcHistory([
      read('a', at(2026, 3, 1), { stored: ['P0301'] }),
      read('b', at(2026, 3, 5), {}),
    ]);
    expect(gone.codes[0]?.absentInLatest).toBe(true);

    const silent = summarizeDtcHistory([
      read('a', at(2026, 3, 1), { stored: ['P0301'] }),
      read('b', at(2026, 3, 5), {}, ['pending']),
    ]);
    expect(silent.codes[0]?.absentInLatest).toBeNull();

    const there = summarizeDtcHistory([read('a', at(2026, 3, 1), { stored: ['P0301'] }), read('b', at(2026, 3, 5), { pending: ['P0301'] })]);
    expect(there.codes[0]).toMatchObject({ absentInLatest: false, lists: ['stored', 'pending'] });
  });

  it('does not depend on the order the reads come in', () => {
    const reads = [read('b', at(2026, 3, 5), { stored: ['P0301'] }), read('a', at(2026, 3, 1), { stored: ['P0301'] })];
    expect(summarizeDtcHistory(reads)).toEqual(summarizeDtcHistory([...reads].reverse()));
  });

  it('uses the local calendar day', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 0, 6, 0, 1).getTime())).toBe('2026-01-06');
  });
});

describe('dates and checking a maintenance entry', () => {
  it('accepts only real dates', () => {
    for (const ok of ['2026-02-28', '2024-02-29', '2000-12-31']) expect(isValidDate(ok)).toBe(true);
    for (const bad of ['2026-02-30', '2025-02-29', '2026-13-01', '26-01-01', '2026-1-1', 'today', '', '1900-01-01', '2026-00-10']) {
      expect(isValidDate(bad)).toBe(false);
    }
    expect(todayISO(new Date(2026, 4, 9, 23, 30).getTime())).toBe('2026-05-09');
  });

  const input = (over: Partial<MaintenanceInput> = {}): MaintenanceInput => ({
    kind: 'oil',
    title: 'Oil change',
    doneOn: '2026-03-01',
    odometerKm: 80000,
    notes: '',
    nextDueOn: '2026-09-01',
    nextDueKm: 90000,
    ...over,
  });

  it('passes a good entry and an entry with the optional parts empty', () => {
    expect(validateMaintenance(input(), '2026-05-01')).toEqual({});
    expect(validateMaintenance(input({ odometerKm: null, nextDueOn: '', nextDueKm: null }), '2026-05-01')).toEqual({});
  });

  it('says what is wrong, field by field', () => {
    const e = validateMaintenance(
      input({ title: '  ', doneOn: '2026-02-31', odometerKm: -5, notes: 'x'.repeat(301), nextDueOn: 'soon', nextDueKm: 0 }),
      '2026-05-01',
    );
    expect(Object.keys(e).sort()).toEqual(['doneOn', 'nextDueKm', 'nextDueOn', 'notes', 'odometerKm', 'title']);
  });

  it('refuses a future work date and a next date that is not later', () => {
    expect(validateMaintenance(input({ doneOn: '2026-06-01' }), '2026-05-01').doneOn).toMatch(/future/);
    expect(validateMaintenance(input({ nextDueOn: '2026-03-01' }), '2026-05-01').nextDueOn).toMatch(/after/);
    expect(validateMaintenance(input({ nextDueKm: 80000 }), '2026-05-01').nextDueKm).toMatch(/above/);
  });
});

describe('what is due', () => {
  let n = 0;
  const rec = (over: Partial<MaintenanceRecord>): MaintenanceRecord => ({
    id: `m${(n += 1)}`,
    vehicleId: 'v1',
    kind: 'oil',
    title: 'Oil change',
    doneOn: '2026-01-01',
    odometerKm: null,
    notes: '',
    nextDueOn: null,
    nextDueKm: null,
    createdAt: n,
    ...over,
  });

  it('judges by date: overdue, due soon, later', () => {
    const items = dueItems(
      [
        rec({ kind: 'oil', nextDueOn: '2026-04-30' }),
        rec({ kind: 'tyres', title: 'Tyres', nextDueOn: '2026-05-20' }),
        rec({ kind: 'brakes', title: 'Brakes', nextDueOn: '2026-12-01' }),
      ],
      '2026-05-01',
    );
    expect(items.map((i) => [i.record.title, i.status])).toEqual([
      ['Oil change', 'overdue'],
      ['Tyres', 'due-soon'],
      ['Brakes', 'later'],
    ]);
    expect(items[0]?.byDate?.daysLeft).toBe(-1);
    expect(items[1]?.byDate?.daysLeft).toBe(19);
  });

  it('judges a distance reminder by the last odometer entered, and only says overdue when it is certain', () => {
    const records = [
      rec({ kind: 'oil', doneOn: '2026-01-01', odometerKm: 80000, nextDueKm: 90000 }),
      rec({ kind: 'tyres', title: 'Tyres', doneOn: '2026-04-01', odometerKm: 89500 }),
    ];
    const near = dueItems(records, '2026-05-01');
    expect(near[0]).toMatchObject({ status: 'due-soon', byDistance: { dueKm: 90000, kmLeft: 500 } });

    const passed = dueItems([...records, rec({ kind: 'brakes', title: 'Brakes', doneOn: '2026-04-20', odometerKm: 90200 })], '2026-05-01');
    expect(passed[0]).toMatchObject({ status: 'overdue' });

    const far = dueItems([rec({ kind: 'oil', odometerKm: 50000, nextDueKm: 60000 })], '2026-05-01');
    expect(far[0]?.status).toBe('later');
  });

  it('has no distance verdict when no odometer was ever entered', () => {
    const [item] = dueItems([rec({ nextDueKm: 90000 })], '2026-05-01');
    expect(item).toMatchObject({ status: 'later', byDistance: null });
  });

  it('lets a newer record of the same job replace the old reminder', () => {
    const items = dueItems(
      [rec({ doneOn: '2026-01-01', nextDueOn: '2026-03-01' }), rec({ doneOn: '2026-04-15', nextDueOn: '2026-10-15' })],
      '2026-05-01',
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe('later');
  });

  it('keeps different "other" jobs apart and skips records with no reminder', () => {
    const items = dueItems(
      [
        rec({ kind: 'other', title: 'Wipers', nextDueOn: '2026-04-01' }),
        rec({ kind: 'other', title: 'Cabin filter', nextDueOn: '2026-04-02' }),
        rec({ kind: 'service', title: 'Service' }),
      ],
      '2026-05-01',
    );
    expect(items.map((i) => i.record.title).sort()).toEqual(['Cabin filter', 'Wipers']);
  });

  it('finds the latest odometer entry, and none when there is none', () => {
    expect(latestOdometer([])).toBeNull();
    expect(latestOdometer([rec({ odometerKm: null })])).toBeNull();
    expect(latestOdometer([rec({ doneOn: '2026-01-01', odometerKm: 80000 }), rec({ doneOn: '2026-03-01', odometerKm: 85000 }), rec({ doneOn: '2026-04-01' })])).toEqual({ km: 85000, on: '2026-03-01' });
  });
});

describe('trends', () => {
  const stat = (i: number, avg: number, count = 100, sensorId = 'temp.coolant'): SessionSensorStat => ({
    sessionId: `s${i}`,
    startedAt: i * 1000,
    simulated: false,
    sensorId,
    count,
    avg,
    min: avg - 5,
    max: avg + 5,
  });
  const trendOf = (avgs: number[]): Trend => buildTrends(avgs.map((a, i) => stat(i, a)))[0] as Trend;

  it('ignores sessions with too few samples, and sensors with fewer than two sessions', () => {
    const trends = buildTrends([stat(1, 90, MIN_SAMPLES - 1), stat(2, 91), stat(1, 5000, 100, 'engine.rpm')]);
    expect(trends).toEqual([]);
    expect(buildTrends([stat(1, 90), stat(2, 91)])[0]?.points).toHaveLength(2);
  });

  it('orders points oldest to newest and sensors by name', () => {
    const trends = buildTrends([stat(3, 3), stat(1, 1), stat(2, 2), stat(2, 9, 100, 'air.maf'), stat(1, 8, 100, 'air.maf')]);
    expect(trends.map((t) => t.sensorId)).toEqual(['air.maf', 'temp.coolant']);
    expect(trends[1]?.points.map((p) => p.avg)).toEqual([1, 2, 3]);
  });

  it('does not compare until there are enough sessions', () => {
    const s = summarizeTrend(trendOf([90, 91, 120]));
    expect(s).toMatchObject({ verdict: 'not-enough', baselineAvg: null, sessions: 3 });
  });

  it('calls a small change steady and a large one higher or lower', () => {
    expect(summarizeTrend(trendOf([90, 92, 88, 91, 90.5])).verdict).toBe('steady');
    expect(summarizeTrend(trendOf([90, 92, 88, 91, 105])).verdict).toBe('higher');
    expect(summarizeTrend(trendOf([90, 92, 88, 91, 70])).verdict).toBe('lower');
  });

  it('handles identical earlier sessions without dividing by nothing', () => {
    expect(summarizeTrend(trendOf([90, 90, 90, 90])).verdict).toBe('steady');
    expect(summarizeTrend(trendOf([90, 90, 90, 95])).verdict).toBe('higher');
  });

  it('only uses the most recent earlier sessions as the baseline', () => {
    const avgs = [200, 200, 200, ...Array.from({ length: 10 }, () => 90), 90];
    const s = summarizeTrend(trendOf(avgs));
    expect(s.baselineAvg).toBe(90);
    expect(s.verdict).toBe('steady');
  });
});

describe('csv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], ['one\ntwo', null]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n"one\ntwo",\r\n');
  });

  it('stops text from being run as a spreadsheet formula, but leaves numbers alone', () => {
    const out = toCsv(['t', 'n'], [['=HYPERLINK("http://x")', -5], ['+1', 2.5], ['@a', 0], ['-x', 1], ['fine', 1]]);
    expect(out).toContain(`"'=HYPERLINK(""http://x"")",-5`);
    expect(out).toContain("'+1,2.5");
    expect(out).toContain("'@a,0");
    expect(out).toContain("'-x,1");
    expect(out).toContain('fine,1');
  });

  it('writes non-finite numbers as empty', () => {
    expect(toCsv(['n'], [[NaN], [Infinity]])).toBe('n\r\n\r\n\r\n');
  });
});

describe('report text and exports', () => {
  const f: Format = {
    date: (ms) => new Date(ms).toISOString().slice(0, 10),
    distanceKm: (km) => `${Math.round(km)} km`,
    sensorLabel: (id) => (id === 'temp.coolant' ? 'Coolant temperature' : id),
    sensorValue: (_id, v) => `${Math.round(v)} °C`,
  };
  const reads = [read('a', Date.UTC(2026, 2, 1, 12), { stored: ['P0301'] }), read('b', Date.UTC(2026, 2, 9, 12), { stored: ['P0301'] })];
  const records: MaintenanceRecord[] = [
    { id: 'm1', vehicleId: 'v1', kind: 'oil', title: 'Oil, filter', doneOn: '2026-01-10', odometerKm: 80000, notes: '=cmd', nextDueOn: '2026-04-01', nextDueKm: 90000, createdAt: 1 },
  ];
  const input = (over: Partial<ReportInput> = {}): ReportInput => ({
    vehicleName: 'Corolla',
    generatedAt: Date.UTC(2026, 4, 1),
    today: '2026-05-01',
    includeSimulated: false,
    codes: summarizeDtcHistory(reads),
    records,
    due: dueItems(records, '2026-05-01'),
    odometer: latestOdometer(records),
    trends: buildTrends([1, 2, 3, 4, 5].map((i) => ({ sessionId: `s${i}`, startedAt: i, simulated: false, sensorId: 'temp.coolant', count: 100, avg: i === 5 ? 110 : 90 + i % 2, min: 80, max: 100 }))),
    ...over,
  });

  it('writes plain, specific lines from the saved data, with the caveats', () => {
    const text = renderReportText(input(), f);
    expect(text).toContain('Motryx vehicle report: Corolla');
    expect(text).toContain('P0301: seen on 2 separate days');
    expect(text).toContain('Still listed in the latest reading.');
    expect(text).toContain('Overdue: Oil, filter was due on 2026-04-01 (30 days ago); distance reminder at 90000 km, about 10000 km after your last odometer entry.');
    expect(text).toContain('Last odometer you entered: 80000 km on 2026-01-10. Motryx does not read the odometer.');
    expect(text).toContain('Coolant temperature: latest session average 110 °C is higher than earlier sessions');
    for (const c of CAVEATS) expect(text).toContain(c);
    const withoutNotes = text.slice(0, text.indexOf('PLEASE NOTE'));
    expect(withoutNotes).not.toMatch(/healthy|faulty|failing|will fail|replace|safe/i);
  });

  it('says so when there is nothing saved, instead of implying all is well', () => {
    const sections = buildReport(input({ codes: summarizeDtcHistory([]), records: [], due: [], odometer: null, trends: [] }), f);
    expect(sections[0]?.lines[0]).toMatch(/No code readings are saved/);
    expect(sections[1]?.lines[0]).toMatch(/No maintenance records yet/);
    expect(sections[2]?.lines[0]).toMatch(/at least two sessions/);
  });

  it('marks simulator data in the header', () => {
    expect(renderReportText(input({ includeSimulated: true }), f)).toContain('Includes simulator data');
  });

  it('exports each table as CSV, including the lists the car answered', () => {
    const dtc = dtcCsv([...reads, read('c', Date.UTC(2026, 2, 10, 12), {}, ['stored'])], f).split('\r\n');
    expect(dtc[0]).toBe('read_on,vehicle,code,list,simulated,lists_answered');
    expect(dtc[1]).toBe('2026-03-01,Corolla,P0301,stored,no,stored pending permanent');
    expect(dtc[3]).toBe('2026-03-10,Corolla,,,no,stored');

    const maint = maintenanceCsv(records, 'Corolla').split('\r\n');
    expect(maint[1]).toBe(`Corolla,Oil and filter,"Oil, filter",2026-01-10,80000,'=cmd,2026-04-01,90000`);

    const trends = trendsCsv([{ sessionId: 's', startedAt: Date.UTC(2026, 2, 1), simulated: false, sensorId: 'temp.coolant', count: 50, avg: 90.12345, min: 80, max: 100 }], 'Corolla', f, () => '°C').split('\r\n');
    expect(trends[1]).toBe('Corolla,2026-03-01,Coolant temperature,°C,50,90.123,80,100,no');
  });
});

it('guards formula prefixes hidden behind whitespace and line breaks', () => {
 const csv = toCsv(['text'], [['  =1+1'], ['\n=1+1'], ['\t+1'], ['@SUM(A1)']]);
 expect(csv).toContain("'  =1+1");
 expect(csv).toContain("'\n=1+1");
 expect(csv).toContain("'\t+1");
});
