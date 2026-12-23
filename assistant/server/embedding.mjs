export const EMBEDDING = { model: 'text-embedding-3-small', dimensions: 512, encoding_format: 'float' };

/** Store a unit vector as base64 int8: a tenth of the size of JSON floats, with no visible loss in ranking. */
export const pack = (v) => { const m = Math.max(...v.map(Math.abs)); return Buffer.from(Int8Array.from(v, (x) => Math.round((x / m) * 127)).buffer).toString('base64'); };
export function unpack(s) {
  const v = Float32Array.from(new Int8Array(Uint8Array.from(Buffer.from(s, 'base64')).buffer));
  const n = Math.hypot(...v); return v.map((x) => x / n);
}
