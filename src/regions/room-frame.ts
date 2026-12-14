// One ordered WebRTC stream for the guest's seat and assignment.
// A helper only forwards the frame. It never unpacks a camera or input.
export const AREA_PACKET = 0xb7;
const HEADER = 9;
export function frameArea(guest: number, epoch: number, bytes: Uint8Array) {
  const out = new Uint8Array(HEADER + bytes.length);
  const meta = new DataView(out.buffer);
  out[0] = AREA_PACKET;
  meta.setUint32(1, guest, true);
  meta.setUint32(5, epoch, true);
  out.set(bytes, HEADER);
  return out;
}
export function readArea(data: ArrayBuffer) {
  if (data.byteLength <= HEADER || data.byteLength > HEADER + 16_000) return;
  const meta = new DataView(data);
  if (meta.getUint8(0) !== AREA_PACKET) return;
  const id = meta.getUint32(1, true),
    epoch = meta.getUint32(5, true);
  if (!id || !epoch) return;
  return { id, epoch, body: new Uint8Array(data, HEADER) };
}
