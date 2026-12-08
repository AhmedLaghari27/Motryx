import { TransportError } from './Transport';

/**
 * Connection settings for an ELM327 over classic Bluetooth (the serial "SPP" profile).
 * - delimiter '' hands over everything received straight away. The default waits for a newline,
 *   but an ELM327 ends its replies with ">" and never sends one.
 * - Cheap adapters often only accept an insecure socket, so that is tried first, then a secure one.
 */
export const CLASSIC_ATTEMPTS: readonly Record<string, unknown>[] = [
  { connectorType: 'rfcomm', delimiter: '', charset: 'ascii', secure: false },
  { connectorType: 'rfcomm', delimiter: '', charset: 'ascii', secure: true },
];

type NativeErrorLike = { code?: string; message?: string };

/** react-native-bluetooth-classic rejects with a code such as CONNECTION_FAILED. */
export function mapClassicError(error: unknown): TransportError {
  if (error instanceof TransportError) return error;
  const e = (error ?? {}) as NativeErrorLike;
  const message = e.message ?? (typeof error === 'string' ? error : 'Bluetooth error');
  if (/permission|BLUETOOTH_CONNECT|SecurityException/i.test(message)) {
    return new TransportError('PERMISSION_DENIED', message);
  }
  switch (e.code) {
    case 'BLUETOOTH_NOT_ENABLED':
      return new TransportError('UNAVAILABLE', message);
    case 'CONNECTION_FAILED':
    case 'ALREADY_CONNECTING':
    case 'ALREADY_CONNECTED':
      return new TransportError('CONNECTION_REFUSED', message);
    case 'NOT_CURRENTLY_CONNECTED':
    case 'CONNECTION_LOST':
    case 'WRITE_FAILED':
      return new TransportError('UNAVAILABLE', message);
    default:
      return new TransportError('UNKNOWN', message);
  }
}
