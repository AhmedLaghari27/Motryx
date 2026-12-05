// BLE values cross the native bridge as base64. ELM327 traffic is plain ASCII.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function textToBase64(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i) & 0xff;
    const b = i + 1 < text.length ? text.charCodeAt(i + 1) & 0xff : null;
    const c = i + 2 < text.length ? text.charCodeAt(i + 2) & 0xff : null;
    out += ALPHABET.charAt(a >> 2);
    out += ALPHABET.charAt(((a & 3) << 4) | ((b ?? 0) >> 4));
    out += b === null ? '=' : ALPHABET.charAt(((b & 15) << 2) | ((c ?? 0) >> 6));
    out += c === null ? '=' : ALPHABET.charAt(c & 63);
  }
  return out;
}

/** NUL bytes are dropped: some adapters pad replies with them. */
export function base64ToText(value: string): string {
  let bits = 0;
  let count = 0;
  let out = '';
  for (const char of value) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) continue; // padding and whitespace
    bits = ((bits << 6) | index) & 0xffffff;
    count += 6;
    if (count >= 8) {
      count -= 8;
      const byte = (bits >> count) & 0xff;
      if (byte !== 0) out += String.fromCharCode(byte);
    }
  }
  return out;
}

export function chunkText(text: string, size: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks;
}
