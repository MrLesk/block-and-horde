import { frameId } from "./sprite-layout.ts";

// Pixels within the packed image followed by offsets from the actor's feet.
type Frame = [x: number, y: number, width: number, height: number, dx: number, dy: number];
declare const __FRAMES__: { width: number; height: number; coords: Frame[] };
declare const __ACTORS__: string;

// The data URL is part of the standalone HTML. Keep the original painted
// sprites available during decode and on browsers that cannot open the sheet.
export let actors: ImageBitmap | HTMLImageElement | undefined;
async function decode() {
  if (typeof __ACTORS__ === "undefined") return false;
  const image = new Image();
  image.src = __ACTORS__;
  try {
    await image.decode();
  } catch {
    return false;
  }
  if (image.naturalWidth !== __FRAMES__.width || image.naturalHeight !== __FRAMES__.height) return false;
  actors =
    typeof createImageBitmap === "function" ? await createImageBitmap(image).catch(() => image) : image;
  return true;
}
export const artReady = decode();

// Exactly one draw per body. The weapon can rotate freely on its own layer.
export function drawActor(
  c: CanvasRenderingContext2D,
  sheet: CanvasImageSource,
  kind: number,
  pose: number,
  angle: number,
  hit: boolean,
  x: number,
  y: number,
) {
  const f = __FRAMES__.coords[frameId(kind, pose, angle, hit)];
  c.drawImage(sheet, f[0], f[1], f[2], f[3], x + f[4], y + f[5], f[2], f[3]);
}
