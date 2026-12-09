import * as Location from 'expo-location';
import { ExpoLocationSource, toSample } from '@/core/gps/expoLocationSource';

jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  getForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));

const mocked = Location as unknown as {
  getForegroundPermissionsAsync: jest.Mock;
  hasServicesEnabledAsync: jest.Mock;
  watchPositionAsync: jest.Mock;
};

const loc = (over: Record<string, unknown> = {}) =>
  ({ timestamp: 123, coords: { latitude: 1, longitude: 2, speed: 5, accuracy: 4, ...over } }) as never;

describe('toSample', () => {
  it('keeps real values', () => {
    expect(toSample(loc())).toEqual({ t: 123, lat: 1, lon: 2, speedMps: 5, accuracyM: 4 });
  });
  it('turns unknown speed and accuracy into null, never zero', () => {
    expect(toSample(loc({ speed: -1, accuracy: -1 }))).toMatchObject({ speedMps: null, accuracyM: null });
    expect(toSample(loc({ speed: null, accuracy: null }))).toMatchObject({ speedMps: null, accuracyM: null });
    expect(toSample(loc({ speed: 0 }))).toMatchObject({ speedMps: 0 });
  });
});

describe('ExpoLocationSource', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted', android: { accuracy: 'fine' } });
    mocked.hasServicesEnabledAsync.mockResolvedValue(true);
  });

  it('asks for the best accuracy and passes fixes on', async () => {
    const remove = jest.fn();
    let callback: (l: unknown) => void = () => undefined;
    mocked.watchPositionAsync.mockImplementation(async (_o, cb) => {
      callback = cb;
      return { remove };
    });
    const source = new ExpoLocationSource();
    const got: unknown[] = [];
    const result = await source.start((s) => got.push(s), () => undefined);
    expect(result).toEqual({ precise: true });
    expect(mocked.watchPositionAsync.mock.calls[0]?.[0]).toMatchObject({ accuracy: 6, distanceInterval: 0 });
    callback(loc());
    expect(got).toHaveLength(1);
    source.stop();
    expect(remove).toHaveBeenCalled();
    callback(loc()); // after stop, nothing is delivered
    expect(got).toHaveLength(1);
  });

  it('says when only approximate location is allowed', async () => {
    mocked.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted', android: { accuracy: 'coarse' } });
    mocked.watchPositionAsync.mockResolvedValue({ remove: jest.fn() });
    expect(await new ExpoLocationSource().start(() => undefined, () => undefined)).toEqual({ precise: false });
  });

  it('refuses without permission or with location services off', async () => {
    mocked.getForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    await expect(new ExpoLocationSource().start(() => undefined, () => undefined)).rejects.toMatchObject({ code: 'PERMISSION' });

    mocked.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mocked.hasServicesEnabledAsync.mockResolvedValue(false);
    await expect(new ExpoLocationSource().start(() => undefined, () => undefined)).rejects.toMatchObject({ code: 'SERVICES_OFF' });
  });

  it('removes a subscription that finished starting after stop', async () => {
    const remove = jest.fn();
    let resolveWatch!: (v: unknown) => void;
    mocked.watchPositionAsync.mockReturnValue(new Promise((r) => (resolveWatch = r)));
    const source = new ExpoLocationSource();
    const starting = source.start(() => undefined, () => undefined);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    source.stop();
    resolveWatch({ remove });
    await starting;
    expect(remove).toHaveBeenCalled();
  });

  it('reports errors from the location provider', async () => {
    let onError: (reason: string) => void = () => undefined;
    mocked.watchPositionAsync.mockImplementation(async (_o, _cb, err) => {
      onError = err;
      return { remove: jest.fn() };
    });
    const errors: unknown[] = [];
    await new ExpoLocationSource().start(() => undefined, (e) => errors.push(e));
    onError('provider gone');
    expect(errors[0]).toMatchObject({ code: 'UNAVAILABLE', message: 'provider gone' });
  });
});
