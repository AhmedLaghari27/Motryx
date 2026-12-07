export type EndReason = 'stopped' | 'disconnected' | 'interrupted' | 'limit' | 'error';

export type Session = {
  id: string;
  vehicleId: string | null;
  /** The vehicle's name when recording started, so it survives renames and deletion */
  vehicleName: string | null;
  adapterName: string | null;
  /** Recorded from the simulator, not a real car */
  simulated: boolean;
  startedAt: number;
  /** null while still recording */
  endedAt: number | null;
  endReason: EndReason | null;
  sampleCount: number;
};

export type Sample = {
  sensorId: string;
  /** Milliseconds after the session started */
  t: number;
  /** Canonical metric value; converted only when shown */
  value: number;
};

export type SensorStats = { sensorId: string; count: number; min: number; avg: number; max: number };
