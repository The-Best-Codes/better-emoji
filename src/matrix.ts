export type Matrix = {
  cells: Uint8Array;
  positions: Uint16Array;
  dates: string[];
};

export const triangleSize = (count: number) => (count * (count + 1)) / 2;

export const cellIndex = (x: number, y: number) =>
  x >= y ? ((x * (x + 1)) >> 1) + y : ((y * (y + 1)) >> 1) + x;

export function pairing(cells: Uint8Array, x: number, y: number): number {
  const value = cells[cellIndex(x, y)];
  if (!value) return 0;
  return x >= y === !(value & 1) ? value >> 1 : -(value >> 1);
}

export function parseMatrix(buffer: ArrayBuffer, count: number): Matrix {
  const bytes = new Uint8Array(buffer);
  const size = triangleSize(count);
  const tail = size + count * 2;
  if (bytes.length <= tail) throw new Error("truncated");
  const positions = new Uint16Array(count);
  for (let i = 0; i < count; i++)
    positions[i] = (bytes[size + i * 2] << 8) | bytes[size + i * 2 + 1];
  return {
    cells: bytes.subarray(0, size),
    positions,
    dates: new TextDecoder().decode(bytes.subarray(tail)).split(","),
  };
}
