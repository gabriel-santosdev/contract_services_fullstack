/**
 * UUIDv7: os primeiros 48 bits são a data e hora, então os ids ficam em ordem de criação.
 * Isso mantém as inserções no fim do índice do banco e permite usar o próprio id como cursor de paginação.
 * Dentro do mesmo milissegundo a ordem é arbitrária, mas estável, e um cursor só precisa disso.
 */
export function uuidv7(now = Date.now()): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(now / 2 ** (8 * (5 - i))) % 256;
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
