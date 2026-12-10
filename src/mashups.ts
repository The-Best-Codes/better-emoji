export type BitCoder = { bit(probability: number, value: number): number };

const SQUASH_KNOTS = [
  1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194, 310, 488, 747, 1101, 1546, 2047,
  2549, 2994, 3348, 3607, 3785, 3901, 3975, 4022, 4050, 4068, 4079, 4085, 4089,
  4092, 4093, 4094,
];

function squash(logit: number): number {
  if (logit > 2047) return 4095;
  if (logit < -2047) return 1;
  const fraction = logit & 127;
  const knot = (logit >> 7) + 16;
  return (
    (SQUASH_KNOTS[knot] * (128 - fraction) +
      SQUASH_KNOTS[knot + 1] * fraction +
      64) >>
    7
  );
}

const STRETCH = new Int16Array(4096);
{
  let filled = 0;
  for (let logit = -2047; logit <= 2047; logit++) {
    const p = squash(logit);
    for (let i = filled; i <= p; i++) STRETCH[i] = logit;
    filled = p + 1;
  }
  for (let i = filled; i < 4096; i++) STRETCH[i] = 2047;
}

const TABLE_BITS = 16;
const HASH_SHIFT = 32 - TABLE_BITS;
const COUNT_LIMIT = 120;
const WEIGHT_RATE = 0.02 / 1048576;
const BLEND_RATE = 0.002 / 1048576;
const ABSENT = 99;
const SLOTS = 64;

class Mixer {
  readonly context: Int32Array;
  readonly select: Int32Array;
  private readonly inputs: number;
  private readonly probability: Uint16Array;
  private readonly seen: Uint8Array;
  private readonly weights: Float64Array[];
  private readonly blend: Float64Array;
  private readonly slot: Int32Array;
  private readonly stretched: Float64Array;
  private readonly weightBase: Int32Array;
  private readonly setProbability: Int32Array;
  private readonly setLogit: Float64Array;
  private mixed = 2048;

  constructor(inputs: number, selectorSizes: number[]) {
    const sets = selectorSizes.length;
    this.inputs = inputs;
    this.context = new Int32Array(inputs);
    this.select = new Int32Array(sets);
    this.probability = new Uint16Array(inputs << TABLE_BITS).fill(32768);
    this.seen = new Uint8Array(inputs << TABLE_BITS);
    this.weights = selectorSizes.map((size) =>
      new Float64Array(size * inputs).fill(0.3),
    );
    this.blend = new Float64Array(sets).fill(1 / sets);
    this.slot = new Int32Array(inputs);
    this.stretched = new Float64Array(inputs);
    this.weightBase = new Int32Array(sets);
    this.setProbability = new Int32Array(sets);
    this.setLogit = new Float64Array(sets);
  }

  predict(): number {
    const { inputs, context, slot, stretched, probability, seen } = this;
    for (let i = 0; i < inputs; i++) {
      const k =
        (i << TABLE_BITS) |
        (Math.imul((context[i] + i * 0x632be5ab) | 0, 0x9e3779b1) >>>
          HASH_SHIFT);
      slot[i] = k;
      stretched[i] = seen[k] ? STRETCH[probability[k] >> 4] : 0;
    }
    let blended = 0;
    for (let j = 0; j < this.weights.length; j++) {
      const weights = this.weights[j];
      const base = this.select[j] * inputs;
      this.weightBase[j] = base;
      let dot = 0;
      for (let i = 0; i < inputs; i++) dot += weights[base + i] * stretched[i];
      let logit = Math.floor(dot);
      if (logit > 2047) logit = 2047;
      if (logit < -2047) logit = -2047;
      this.setLogit[j] = logit;
      this.setProbability[j] = squash(logit);
      blended += this.blend[j] * logit;
    }
    return (this.mixed = squash(Math.floor(blended)));
  }

  update(bit: number): void {
    const { inputs, slot, stretched, probability, seen } = this;
    const target = bit << 12;
    const blendError = (target - this.mixed) * BLEND_RATE;
    for (let j = 0; j < this.weights.length; j++) {
      const error = (target - this.setProbability[j]) * WEIGHT_RATE;
      const weights = this.weights[j];
      const base = this.weightBase[j];
      for (let i = 0; i < inputs; i++)
        weights[base + i] += error * stretched[i];
      this.blend[j] += blendError * this.setLogit[j];
    }
    const goal = bit ? 65535 : 0;
    for (let i = 0; i < inputs; i++) {
      const k = slot[i];
      const count = seen[k];
      probability[k] += Math.trunc((goal - probability[k]) / (count + 1.5));
      if (count < COUNT_LIMIT) seen[k] = count + 1;
    }
  }
}

const presence = (date: number) => (date === ABSENT ? 2 : date ? 1 : 0);

export function codeCells(
  coder: BitCoder,
  count: number,
  dateCount: number,
  firstDate: Uint8Array,
  ref1: Int32Array,
  ref2: Int32Array,
  dated: Uint8Array,
  leftward: Uint8Array,
  encoding: boolean,
): void {
  const N = count;
  const exists = new Mixer(6, [1, 27, N, N]);
  const dateIs = new Mixer(11, [8, 1024, 512, N, N]);
  const isLeft = new Mixer(8, [1, 27, dateCount + 1, N, 81]);
  const columnHits = new Uint8Array(N);
  const rowTranslate = new Uint8Array(N * SLOTS);
  const columnTranslate = new Uint8Array(N * SLOTS);
  const recent = new Uint8Array(N * SLOTS);
  const recentLength = new Uint8Array(N);
  const lastSides = new Uint8Array(N * SLOTS);
  const sideBalance = new Int16Array(N * SLOTS);
  const candidates = new Uint8Array(SLOTS);
  const offered = new Int32Array(SLOTS).fill(-1);
  let cell = 0;
  let candidateCount = 0;
  let minDate = 0;

  const offer = (date: number) => {
    if (date && date !== ABSENT && date >= minDate && offered[date] !== cell) {
      offered[date] = cell;
      candidates[candidateCount++] = date;
    }
  };
  const touch = (emoji: number, date: number) => {
    const base = emoji * SLOTS;
    const length = recentLength[emoji];
    let k = 0;
    while (k < length && recent[base + k] !== date) k++;
    if (k === length) recentLength[emoji] = length + 1;
    for (; k > 0; k--) recent[base + k] = recent[base + k - 1];
    recent[base] = date;
  };
  const sideOf = (index: number, date: number) =>
    index >= 0 && dated[index] === date ? leftward[index] : 2;

  const ec = exists.context;
  const es = exists.select;
  const dc = dateIs.context;
  const ds = dateIs.select;
  const lc = isLeft.context;
  const ls = isLeft.select;

  for (let a = 0; a < N; a++) {
    let rowHits = 0;
    const firstA = firstDate[a];
    const rowRef = ref1[a];
    const rowRef2 = ref2[a];
    const row = a * N;
    for (let b = 0; b <= a; b++) {
      const colRef = ref1[b];
      const colRef2 = ref2[b];
      const up = rowRef >= 0 ? dated[rowRef * N + b] : ABSENT;
      const side = colRef >= 0 ? dated[row + colRef] : ABSENT;
      const corner =
        rowRef >= 0 && colRef >= 0 ? dated[rowRef * N + colRef] : ABSENT;
      const west = b > 0 ? dated[row + b - 1] : ABSENT;
      const up2 = rowRef2 >= 0 ? dated[rowRef2 * N + b] : ABSENT;
      const side2 = colRef2 >= 0 ? dated[row + colRef2] : ABSENT;
      const north = a > 0 && b < a ? dated[row - N + b] : ABSENT;
      const near = presence(up) + 3 * presence(side);
      const nearCorner = near + 9 * presence(corner);
      const westHere = presence(west);
      ec[0] =
        nearCorner + 27 * presence(up2) + 81 * presence(side2) + 243 * westHere;
      ec[1] = near + 9 * (rowHits & 7) + 100 * (columnHits[b] & 7);
      ec[2] = a * 9 + near;
      ec[3] = b * 9 + near;
      ec[4] =
        nearCorner +
        27 * presence(north) +
        81 * westHere +
        243 * (b === a ? 1 : 0);
      ec[5] = up + 100 * side;
      es[0] = 0;
      es[1] = nearCorner;
      es[2] = a;
      es[3] = b;
      const present = coder.bit(
        exists.predict(),
        encoding && dated[row + b] ? 1 : 0,
      );
      exists.update(present);

      let date = 0;
      if (present) {
        const actual = encoding ? dated[row + b] : 0;
        const firstB = firstDate[b];
        minDate = firstA > firstB ? firstA : firstB;
        const upMapped = up === ABSENT ? ABSENT : rowTranslate[a * SLOTS + up];
        const sideMapped =
          side === ABSENT ? ABSENT : columnTranslate[b * SLOTS + side];
        let newest = 0;
        if (up !== ABSENT && up > newest) newest = up;
        if (side !== ABSENT && side > newest) newest = side;
        if (up2 !== ABSENT && up2 > newest) newest = up2;
        if (side2 !== ABSENT && side2 > newest) newest = side2;
        const agreement =
          (up === side ? 1 : 0) |
          (up === up2 ? 2 : 0) |
          (side === side2 ? 4 : 0) |
          (side === up2 ? 8 : 0) |
          (up === side2 ? 16 : 0) |
          (up2 === side2 ? 32 : 0);
        const possible = dateCount - minDate + 1;
        cell++;
        candidateCount = 0;
        offer(up);
        offer(side);
        offer(upMapped);
        offer(sideMapped);
        offer(up2);
        offer(side2);
        offer(west);
        offer(firstA);
        const primary = candidateCount;
        let stage = 0;
        let cursor = 0;
        for (let i = 0; ; i++) {
          while (i >= candidateCount) {
            if (stage === 0) {
              if (cursor < recentLength[a]) offer(recent[a * SLOTS + cursor++]);
              else {
                stage = 1;
                cursor = 0;
              }
            } else if (stage === 1) {
              if (cursor < recentLength[b]) offer(recent[b * SLOTS + cursor++]);
              else {
                stage = 2;
                cursor = dateCount;
              }
            } else offer(cursor--);
          }
          const guess = candidates[i];
          if (i === possible - 1) {
            date = guess;
            break;
          }
          const rank = i < 7 ? i : 7;
          const matches =
            (up === guess ? 1 : 0) |
            (side === guess ? 2 : 0) |
            (up2 === guess ? 4 : 0) |
            (side2 === guess ? 8 : 0) |
            (west === guess ? 16 : 0) |
            (corner === guess ? 32 : 0) |
            (north === guess ? 64 : 0);
          const mapped =
            (upMapped === guess ? 1 : 0) |
            (sideMapped === guess ? 2 : 0) |
            (upMapped === up ? 4 : 0) |
            (sideMapped === side ? 8 : 0);
          const flags =
            (guess === firstA ? 1 : 0) |
            (guess === newest ? 2 : 0) |
            (guess > newest ? 4 : 0);
          const ranked = rank + 8 * guess + 512 * (i < primary ? 1 : 0);
          dc[0] =
            rank +
            8 * matches +
            1024 * (corner === up ? 1 : 0) +
            2048 * (corner === side ? 1 : 0) +
            4096 * flags +
            32768 * mapped;
          dc[1] = ranked + 1024 * a;
          dc[2] = ranked + 1024 * b;
          dc[3] =
            rank +
            8 * matches +
            1024 * (rowHits & 7) +
            8192 * (columnHits[b] & 7);
          dc[4] =
            rank +
            8 * guess +
            512 * (up === ABSENT ? 0 : up) +
            32768 * (side === ABSENT ? 0 : side);
          dc[5] = rank + 8 * a + 8192 * (matches & 3) + 32768 * flags;
          dc[6] = rank + 8 * b + 8192 * (matches & 3) + 32768 * flags;
          dc[7] =
            rank +
            8 * (matches & 15) +
            128 * agreement +
            8192 * flags +
            65536 * mapped;
          dc[8] =
            rank +
            8 * guess +
            512 * firstA +
            32768 * flags +
            262144 * (matches & 3);
          dc[9] = rank + 8 * guess + 512 * up + 65536 * a;
          dc[10] = rank + 8 * guess + 512 * side + 65536 * b;
          ds[0] = rank;
          ds[1] = rank + 8 * matches;
          ds[2] = rank + 8 * agreement;
          ds[3] = a;
          ds[4] = b;
          const hit = coder.bit(dateIs.predict(), actual === guess ? 1 : 0);
          dateIs.update(hit);
          if (hit) {
            date = guess;
            break;
          }
        }
        touch(a, date);
        if (a !== b) touch(b, date);
      }

      dated[row + b] = dated[b * N + a] = date;
      if (up !== ABSENT) rowTranslate[a * SLOTS + up] = date;
      if (side !== ABSENT) columnTranslate[b * SLOTS + side] = date;
      rowHits = (rowHits << 1) | (date === up ? 1 : 0);
      columnHits[b] = (columnHits[b] << 1) | (date === side ? 1 : 0);

      if (!date) continue;
      if (a === b) {
        leftward[row + b] = 1;
        continue;
      }
      const upSide = sideOf(rowRef >= 0 ? rowRef * N + b : -1, date);
      const sideSide = sideOf(colRef >= 0 ? row + colRef : -1, date);
      const westSide = sideOf(b > 0 ? row + b - 1 : -1, date);
      const up2Side = sideOf(rowRef2 >= 0 ? rowRef2 * N + b : -1, date);
      const side2Side = sideOf(colRef2 >= 0 ? row + colRef2 : -1, date);
      const slotA = a * SLOTS + date;
      const slotB = b * SLOTS + date;
      const lastA = lastSides[slotA];
      const lastB = lastSides[slotB];
      const balanceA = Math.max(-2, Math.min(2, sideBalance[slotA])) + 2;
      const balanceB = Math.max(-2, Math.min(2, sideBalance[slotB])) + 2;
      lc[0] =
        upSide + 3 * sideSide + 9 * westSide + 27 * up2Side + 81 * side2Side;
      lc[1] = slotA;
      lc[2] = slotB;
      lc[3] = date + 64 * upSide + 256 * sideSide;
      lc[4] = a * 9 + upSide + 3 * sideSide;
      lc[5] = lastA + 9 * lastB + 81 * date;
      lc[6] =
        lastA +
        9 * lastB +
        81 * upSide +
        243 * sideSide +
        729 * (firstA === date ? 1 : 0) +
        1458 * (firstDate[b] === date ? 1 : 0);
      lc[7] = balanceA + 5 * balanceB + 25 * date;
      ls[0] = 0;
      ls[1] = upSide + 3 * sideSide + 9 * westSide;
      ls[2] = date;
      ls[3] = a;
      ls[4] = lastA + 9 * lastB;
      const left = coder.bit(
        isLeft.predict(),
        encoding ? leftward[row + b] : 0,
      );
      isLeft.update(left);
      leftward[row + b] = left;
      leftward[b * N + a] = left ^ 1;
      lastSides[slotA] = ((lastA << 1) & 7) | left | 4;
      lastSides[slotB] = ((lastB << 1) & 7) | (left ^ 1) | 4;
      sideBalance[slotA] += left ? 1 : -1;
      sideBalance[slotB] += left ? -1 : 1;
    }
  }
}

const bitWidth = (values: number) => {
  let bits = 0;
  while (1 << bits < values) bits++;
  return bits;
};

export function codeTables(
  coder: BitCoder,
  count: number,
  firstDateByEmoji: Uint8Array,
  ref1: Int32Array,
  ref2: Int32Array,
  encoding: boolean,
): void {
  const tree = new Uint16Array(SLOTS).fill(2048);
  for (let i = 0; i < count; i++) {
    const actual = encoding ? firstDateByEmoji[i] : 0;
    let node = 1;
    for (let k = 5; k >= 0; k--) {
      const bit = coder.bit(tree[node], (actual >> k) & 1);
      const moved = tree[node] + (((bit << 12) - tree[node]) >> 3);
      tree[node] = moved < 32 ? 32 : moved > 4064 ? 4064 : moved;
      node = node * 2 + bit;
    }
    firstDateByEmoji[i] = node - SLOTS;
  }
  const uniform = (bits: number, actual: number) => {
    let value = 0;
    for (let k = bits - 1; k >= 0; k--)
      value |= coder.bit(2048, (actual >> k) & 1) << k;
    return value;
  };
  for (let a = 1; a < count; a++) {
    const bits = bitWidth(a);
    ref1[a] = uniform(bits, encoding ? ref1[a] : 0);
    if (a > 1) ref2[a] = uniform(bits, encoding ? ref2[a] : 0);
  }
}

export function storedPositions(firstDateByEmoji: Uint8Array): Uint16Array {
  const order = Array.from(firstDateByEmoji, (_, i) => i).sort(
    (x, y) => firstDateByEmoji[x] - firstDateByEmoji[y] || x - y,
  );
  const positions = new Uint16Array(order.length);
  order.forEach((emoji, k) => (positions[emoji] = k));
  return positions;
}

function createReader(bytes: Uint8Array, start: number): BitCoder {
  let offset = start;
  let low = 0;
  let high = 0xffffffff;
  let code = 0;
  const shiftIn = () => {
    const next = offset < bytes.length ? bytes[offset++] : 0;
    code = ((code << 8) | next) >>> 0;
  };
  for (let k = 0; k < 4; k++) shiftIn();
  return {
    bit(probability) {
      const split = low + Math.floor((high - low) / 4096) * probability;
      const bit = code <= split ? 1 : 0;
      if (bit) high = split;
      else low = split + 1;
      while (((low ^ high) & 0xff000000) === 0) {
        low = (low << 8) >>> 0;
        high = ((high << 8) | 255) >>> 0;
        shiftIn();
      }
      return bit;
    },
  };
}

export type Mashups = {
  cells: Uint8Array;
  positions: Uint16Array;
  dates: string[];
};

export function decodeMashups(bytes: Uint8Array, count: number): Mashups {
  const dates: string[] = [];
  let offset = 1;
  let day = 0;
  for (let i = 0; i < bytes[0]; i++) {
    let delta = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = bytes[offset++];
      delta += (byte & 127) * 2 ** shift;
      shift += 7;
    } while (byte & 128);
    day += delta;
    dates.push(String(day));
  }
  const reader = createReader(bytes, offset);
  const firstDateByEmoji = new Uint8Array(count);
  const ref1 = new Int32Array(count).fill(-1);
  const ref2 = new Int32Array(count).fill(-1);
  codeTables(reader, count, firstDateByEmoji, ref1, ref2, false);
  const positions = storedPositions(firstDateByEmoji);
  const firstDate = new Uint8Array(count);
  positions.forEach((at, emoji) => (firstDate[at] = firstDateByEmoji[emoji]));
  const cells = new Uint8Array(count * count);
  const leftward = new Uint8Array(count * count);
  codeCells(
    reader,
    count,
    dates.length,
    firstDate,
    ref1,
    ref2,
    cells,
    leftward,
    false,
  );
  for (let i = 0; i < cells.length; i++) if (!leftward[i]) cells[i] = 0;
  return { cells, positions, dates };
}
