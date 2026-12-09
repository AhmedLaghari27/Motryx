import * as Location from 'expo-location';
import { LocationError, type GpsSample, type LocationSource } from './types';

/** Phone location through expo-location, asking for the best accuracy and the fastest updates. */
export class ExpoLocationSource implements LocationSource {
  private subscription: Location.LocationSubscription | null = null;
  private generation = 0;

  async start(
    onSample: (sample: GpsSample) => void,
    onError: (error: LocationError) => void,
  ): Promise<{ precise: boolean }> {
    this.stop();
    const generation = this.generation;

    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted') throw new LocationError('PERMISSION', 'Location permission is not granted');
    // Android 12+ can grant "approximate" only. iPhone does not say here, so poor accuracy shows in the grade.
    const precise = permission.android?.accuracy !== 'coarse';

    if (!(await Location.hasServicesEnabledAsync())) {
      throw new LocationError('SERVICES_OFF', 'Location services are turned off');
    }

    const subscription = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 0 },
      (location) => {
        if (generation === this.generation) onSample(toSample(location));
      },
      (reason) => {
        if (generation === this.generation) onError(new LocationError('UNAVAILABLE', reason));
      },
    );
    if (generation !== this.generation) {
      subscription.remove(); // stopped while starting
      return { precise };
    }
    this.subscription = subscription;
    return { precise };
  }

  stop(): void {
    this.generation += 1;
    this.subscription?.remove();
    this.subscription = null;
  }
}

/** Android and iPhone use null or a negative number for "unknown", so both become null. */
export function toSample(location: Location.LocationObject): GpsSample {
  const { latitude, longitude, speed, accuracy } = location.coords;
  return {
    t: location.timestamp,
    lat: latitude,
    lon: longitude,
    speedMps: typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed : null,
    accuracyM: typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
  };
}
