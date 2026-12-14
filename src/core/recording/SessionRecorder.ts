import { getSensorById } from '@/core/obd/pid-registry/registry';
import type { TelemetryStore } from '@/core/telemetry/TelemetryStore';
import type { EndReason, Sample } from '@/types/session';
import type { NewSession } from '@/data/repositories/sessionRepository';

/** Where recorded data goes. The app uses SQLite; tests use memory. */
export interface SessionSink {
  create(session: NewSession): Promise<void>;
  append(sessionId: string, samples: readonly Sample[]): Promise<void>;
  finish(sessionId: string, endedAt: number, reason: EndReason): Promise<void>;
}

export type RecorderDeps = {
  telemetry: Pick<TelemetryStore, 'get' | 'subscribe'>;
  /** Keeps the recorded sensors being polled, even when their screen is closed */
  setInterest: (pids: number[]) => void;
  clearInterest: () => void;
  sink: SessionSink;
  now?: () => number;
  flushMs?: number;
  maxSamples?: number;
};

export type RecorderStatus = { active: boolean; sessionId: string | null; startedAt: number | null; samples: number; error: string | null };

export const MAX_SAMPLES = 150_000;

type Meta = Omit<NewSession, 'startedAt'>;

/**
 * Records only what the car really reported: a sample is a LIVE reading with a number, taken after
 * recording began, and each reading is saved once. Stale, error and unsupported readings leave a gap.
 */
export class SessionRecorder {
  private readonly deps: Required<Omit<RecorderDeps, 'sink' | 'telemetry' | 'setInterest' | 'clearInterest'>> &
    Pick<RecorderDeps, 'sink' | 'telemetry' | 'setInterest' | 'clearInterest'>;
  private status: RecorderStatus = { active: false, sessionId: null, startedAt: null, samples: 0, error: null };
  private buffer: Sample[] = [];
  private lastSeen = new Map<string, number>();
  private unsubscribers: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private starting: Promise<void> | null = null;
  private stopping: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(deps: RecorderDeps) {
    this.deps = { now: Date.now, flushMs: 2000, maxSamples: MAX_SAMPLES, ...deps };
  }

  getStatus(): RecorderStatus {
    return this.status;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Returns false if already recording, or there is nothing to record. */
  async start(meta: Meta, sensorIds: readonly string[]): Promise<boolean> {
    const sensors = sensorIds.flatMap((id) => {
      const def = getSensorById(id);
      return def ? [def] : [];
    });
    if (this.status.active || this.stopping || sensors.length === 0) return false;

    const startedAt = this.deps.now();
    this.status = { active: true, sessionId: meta.id, startedAt, samples: 0, error: null };
    this.buffer = [];
    this.lastSeen = new Map();
    try {
      this.starting = this.deps.sink.create({ ...meta, startedAt });
      await this.starting;
    } catch {
      this.status = { active: false, sessionId: null, startedAt: null, samples: 0, error: 'Could not start recording.' };
      this.emit();
      return false;
    }

    if (!this.status.active) return false; // stopped while the session row was being created

    for (const sensor of sensors) {
      this.unsubscribers.push(this.deps.telemetry.subscribe(sensor.id, () => this.onReading(sensor.id, startedAt)));
    }
    this.deps.setInterest(sensors.map((s) => s.pid));
    this.emit();
    return true;
  }

  /** Safe to call twice: the second call waits for the first to finish saving. */
  stop(reason: EndReason = 'stopped'): Promise<void> {
    if (this.stopping) return this.stopping;
    if (!this.status.active) return Promise.resolve();
    this.stopping = this.finishUp(reason).finally(() => {
      this.stopping = null;
    });
    return this.stopping;
  }

  private async finishUp(reason: EndReason): Promise<void> {
    const { sessionId } = this.status;
    if (!sessionId) return;
    this.status = { ...this.status, active: false };
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers = [];
    this.deps.clearInterest();
    await this.starting?.catch(() => undefined);
    await this.flush();
    try {
      await this.deps.sink.finish(sessionId, this.deps.now(), this.status.error ? 'error' : reason);
    } catch {
      this.status = { ...this.status, error: 'Could not finish saving the session.' };
    }
    this.emit();
  }

  private onReading(sensorId: string, startedAt: number): void {
    if (!this.status.active) return;
    const reading = this.deps.telemetry.get(sensorId);
    if (!reading || reading.status !== 'live' || typeof reading.value !== 'number' || !Number.isFinite(reading.value) || reading.timestamp === null) return;
    if (reading.timestamp < startedAt || this.lastSeen.get(sensorId) === reading.timestamp) return;
    this.lastSeen.set(sensorId, reading.timestamp);
    this.buffer.push({ sensorId, t: reading.timestamp - startedAt, value: reading.value });

    if (this.status.samples + this.buffer.length >= this.deps.maxSamples) {
      void this.stop('limit');
    } else if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), this.deps.flushMs);
    }
  }

  /** Writes buffered samples. Writes run one after another so batches never overlap. */
  private flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const batch = this.buffer;
    this.buffer = [];
    const { sessionId } = this.status;
    if (batch.length === 0 || !sessionId) return this.writing;

    this.writing = this.writing.then(async () => {
      try {
        await this.deps.sink.append(sessionId, batch);
        this.status = { ...this.status, samples: this.status.samples + batch.length };
      } catch {
        // Keep what is already saved; stop rather than record with holes the person cannot see.
        this.status = { ...this.status, error: 'Saving failed, so recording stopped.' };
        if (this.status.active) void this.stop('error');
      }
      this.emit();
    });
    return this.writing;
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}
