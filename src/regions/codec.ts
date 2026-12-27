// Reliable ordered channels. Each number uses only as many bytes as its
// value needs, so a change of one tile usually fits in one byte.
const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });
export const MAX_FRAME = 1_500_000;
export class Writer {
  private data: Uint8Array<ArrayBuffer>;
  private i = 0;
  private view?: DataView;
  constructor(size = 96) {
    this.data = new Uint8Array(size);
  }
  get length() {
    return this.i;
  }
  private space(n: number) {
    if (this.i + n <= this.data.length) return;
    if (this.i + n > MAX_FRAME) throw Error("Frame too large");
    const next = new Uint8Array(Math.min(MAX_FRAME, Math.max(this.data.length * 2, this.i + n)));
    next.set(this.data);
    this.data = next;
    this.view = undefined;
  }
  byte(n: number) {
    this.space(1);
    this.data[this.i++] = n;
    return this;
  }
  uint(n: number) {
    if (!Number.isSafeInteger(n) || n < 0) throw Error("Invalid unsigned value");
    this.space(8);
    while (n >= 128) {
      this.data[this.i++] = (n & 127) | 128;
      n = Math.floor(n / 128);
    }
    this.data[this.i++] = n;
    return this;
  }
  float(n: number) {
    if (!Number.isFinite(n)) throw Error("Invalid coordinate");
    this.space(8);
    (this.view ??= new DataView(this.data.buffer)).setFloat64(this.i, n, true);
    this.i += 8;
    return this;
  }
  int(n: number) {
    return this.uint(n < 0 ? -2 * n - 1 : n * 2);
  }
  raw(a: Uint8Array) {
    this.space(a.length);
    this.data.set(a, this.i);
    this.i += a.length;
    return this;
  }
  bytes(a: Uint8Array) {
    return this.uint(a.length).raw(a);
  }
  text(s: string) {
    return this.bytes(enc.encode(s));
  }
  done() {
    return this.data.slice(0, this.i);
  }
}
export class Reader {
  readonly data: Uint8Array;
  private i = 0;
  private view?: DataView;
  constructor(data: Uint8Array) {
    if (data.length > MAX_FRAME) throw Error("Frame too large");
    this.data = data;
  }
  get remaining() {
    return this.data.length - this.i;
  }
  byte() {
    if (this.i >= this.data.length) throw Error("Short frame");
    return this.data[this.i++];
  }
  uint(max = Number.MAX_SAFE_INTEGER) {
    let n = 0,
      factor = 1;
    for (let i = 0; i < 8; i++) {
      const b = this.byte();
      n += (b & 127) * factor;
      if (b < 128) {
        if (n > max || !Number.isSafeInteger(n) || (i > 0 && b === 0)) throw Error("Invalid number");
        return n;
      }
      factor *= 128;
    }
    throw Error("Oversized number");
  }
  float() {
    if (this.remaining < 8) throw Error("Short coordinate");
    const n = (this.view ??= new DataView(
      this.data.buffer,
      this.data.byteOffset,
      this.data.byteLength,
    )).getFloat64(this.i, true);
    this.i += 8;
    if (!Number.isFinite(n)) throw Error("Invalid coordinate");
    return n;
  }
  int() {
    const u = this.uint();
    return u % 2 ? -(u + 1) / 2 : u / 2;
  }
  raw(n: number) {
    if (!Number.isInteger(n) || n < 0 || this.i + n > this.data.length) throw Error("Invalid size");
    const b = this.data.subarray(this.i, this.i + n);
    this.i += n;
    return b;
  }
  bytes(max = MAX_FRAME) {
    return this.raw(this.uint(max));
  }
  text(max = MAX_FRAME) {
    return dec.decode(this.bytes(max));
  }
  end() {
    if (this.remaining) throw Error("Trailing bytes");
  }
}

export type Rows = Map<number, number[]>;
// Bit zero selects the operation. A player with all supplies and knockback
// needs more than 31 flags. Keep the whole mask within a safe JS integer,
// using arithmetic above the range of JavaScript's 32-bit bitwise operators.
const MAX_FIELDS = 52;
const flags = Array.from({ length: MAX_FIELDS }, (_, i) => 2 ** (i + 1));
const changed = (mask: number, i: number) => i < 31 ? mask & (2 << i) : Math.floor(mask / flags[i]) & 1;

// The ordinary format handles arbitrary rows. Scene pages can also
// encode common starting states with a known template. Private journal
// metadata uses the plain format even when a key resembles an actor ID.
export type RowTemplate = {
  write: (out: Writer, id: number, row: number[]) => boolean;
  read: (input: Reader, id: number) => number[];
  change?: (id: number, row: number[], old: number[], mask: number) => number;
  advance?: (id: number, row: number[], code: number) => boolean;
};

// A zero mask deletes a row. One starts a complete row, three uses the
// template. Even masks select fields of an existing row for changes.
// Other odd values represent complete operations on an existing row.
export function diff(out: Writer, now: Rows | undefined, before?: Rows, template?: RowTemplate) {
  if (before) for (const id of before.keys()) if (!now?.has(id)) out.uint(id).byte(0);
  if (!now) return;
  for (const [id, row] of now) writeRow(out, id, row, before?.get(id), template);
}
export function writeRow(
  out: Writer,
  id: number,
  row: number[],
  old: number[] | undefined,
  template?: RowTemplate,
) {
  if (old === row) return;
  if (row.length > MAX_FIELDS) throw Error("Too many row fields");
  if (!old || old.length !== row.length) {
    if (template?.write(out, id, row)) return;
    out.uint(id).byte(1).uint(row.length);
    for (const v of row) out.int(v);
    return;
  }
  let mask = 0;
  for (let i = 0; i < row.length; i++) if (row[i] !== old[i]) mask += flags[i];
  if (!mask) return;
  const code = mask <= 0xffffffff && template?.change?.(id, row, old, mask);
  out.uint(id).uint(code || mask);
  if (!code) for (let i = 0; i < row.length; i++) if (changed(mask, i)) out.int(row[i] - old[i]);
}
export function readRows(
  data: Uint8Array,
  rows: Rows,
  verify?: (id: number, row: number[]) => void,
  inPlace = false,
  template?: RowTemplate,
) {
  const b = new Reader(data);
  while (b.remaining) {
    const id = b.uint(0xffffffff * 16 + 15),
      mask = b.uint(2 ** (MAX_FIELDS + 1) - 1);
    if (mask === 0) {
      if (!rows.delete(id)) throw Error("Unknown removed entity");
      continue;
    }
    let row: number[];
    if (mask === 3 && template) row = template.read(b, id);
    else if (mask === 1) {
      const n = b.uint(MAX_FIELDS);
      row = [];
      for (let i = 0; i < n; i++) row.push(b.int());
    } else {
      const old = rows.get(id);
      if (!old) throw Error("Invalid delta");
      row = inPlace ? old : old.slice();
      if (mask & 1) {
        if (mask > 0xffffffff || !template?.advance?.(id, row, mask)) throw Error("Invalid delta");
      } else {
        if (mask >= 2 ** (old.length + 1)) throw Error("Invalid delta");
        for (let i = 0; i < row.length; i++) if (changed(mask, i)) row[i] += b.int();
      }
    }
    verify?.(id, row);
    rows.set(id, row);
  }
}
