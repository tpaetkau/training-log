/** Turns the API's export into files: one JSON file, or a zip with one CSV per tab. */
import type { Actions } from '../../../shared/api';

export type Export = Actions['export']['data'];
type Cell = string | number | boolean | null;

const QUOTED = /[",\r\n]|^\s|\s$/;
function csvCell(v: Cell): string {
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  const text = String(v);
  return QUOTED.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One tab as CSV (RFC 4180). The mark at the start makes Excel read accents correctly. */
export function toCsv({ columns, rows }: { columns: string[]; rows: Cell[][] }): string {
  return `\ufeff${[columns, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export const dayOf = (e: Export) => e.exported_at.slice(0, 10);

export function jsonFile(e: Export): File {
  return new File([JSON.stringify(e, null, 1)], `training-log-${dayOf(e)}.json`, { type: 'application/json' });
}

export function csvZip(e: Export): File {
  const files = Object.entries(e.tabs).map(([tab, table]) => ({ name: `${tab}.csv`, text: toCsv(table) }));
  return new File([zip(files, e.exported_at)], `training-log-${dayOf(e)}-csv.zip`, { type: 'application/zip' });
}

// ---------------------------------------------------------------------------
// Zip, without compression: a few small text files don't need a library.
// ---------------------------------------------------------------------------

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Numbers as little-endian bytes: [value, size in bytes] pairs. */
function record(...fields: Array<[value: number, size: 2 | 4]>): Uint8Array {
  const out = new DataView(new ArrayBuffer(fields.reduce((n, f) => n + f[1], 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(out.buffer);
}

/** `stamp` is local time as text, like 2026-12-23T14:05:00. Zip has no time zones. */
export function zip(files: ReadonlyArray<{ name: string; text: string }>, stamp: string): Uint8Array<ArrayBuffer> {
  const [y, mo, d, h, mi, s] = stamp.split(/\D/).map(Number) as [number, number, number, number, number, number];
  const time = (h << 11) | (mi << 5) | (s >> 1);
  const date = ((y - 1980) << 9) | (mo << 5) | d;
  const UTF8 = 0x0800;
  const encode = new TextEncoder();
  const body: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = encode.encode(f.name);
    const data = encode.encode(f.text);
    const about: Array<[number, 2 | 4]> = [[20, 2], [UTF8, 2], [0, 2], [time, 2], [date, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const head = record([0x04034b50, 4], ...about);
    body.push(head, name, data);
    directory.push(record([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name);
    offset += head.length + name.length + data.length;
  }
  const size = directory.reduce((n, p) => n + p.length, 0);
  const parts = [...body, ...directory, record([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])];
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
