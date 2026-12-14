/** The three lists a car can hold codes in. */
export type DtcList = 'stored' | 'pending' | 'permanent';
export const DTC_LISTS: readonly DtcList[] = ['stored', 'pending', 'permanent'];

export type DtcFinding = { code: string; list: DtcList };

/** One time the codes were read. `answered` says which lists the car actually replied to. */
export type DiagnosticRead = {
  id: string;
  vehicleId: string;
  vehicleName: string | null;
  readAt: number;
  simulated: boolean;
  answered: Record<DtcList, boolean>;
  findings: DtcFinding[];
};

export type MaintenanceKind =
  | 'oil'
  | 'tyres'
  | 'brakes'
  | 'battery'
  | 'air-filter'
  | 'coolant'
  | 'spark-plugs'
  | 'service'
  | 'inspection'
  | 'other';

/** Written by the person. Dates are YYYY-MM-DD. Distances are kilometres, whatever the display unit. */
export type MaintenanceRecord = {
  id: string;
  vehicleId: string;
  kind: MaintenanceKind;
  title: string;
  doneOn: string;
  odometerKm: number | null;
  notes: string;
  nextDueOn: string | null;
  nextDueKm: number | null;
  createdAt: number;
};

/** What a recorded session says about one sensor. */
export type SessionSensorStat = {
  sessionId: string;
  startedAt: number;
  simulated: boolean;
  sensorId: string;
  count: number;
  avg: number;
  min: number;
  max: number;
};
