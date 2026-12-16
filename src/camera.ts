import { H, W } from "./game.ts";

export const PAD = 108;

// A 4K screen at the game's maximum pixel scale. Keep larger displays
// within the same camera budget, including portrait and ultrawide screens.
const MAX_PIXELS = 412_000;

export function canvasSize(width: number, height: number, maxScale = 4.5): [number, number] {
  const scale = Math.max(
    width / (W + 110),
    height / (H + 116),
    Math.sqrt((width * height) / MAX_PIXELS),
    Math.min(maxScale, Math.max(1.45, Math.sqrt((width * height) / 188000))),
  );
  return [Math.max(1, Math.round(width / scale)), Math.max(1, Math.round(height / scale))];
}

export function validCanvas(width: number, height: number) {
  // Allow for rounding each dimension up by half a pixel.
  return (
    width >= 1 &&
    height >= 1 &&
    width <= W + 110 &&
    height <= H + 116 &&
    (width - 0.5) * (height - 0.5) <= MAX_PIXELS
  );
}

export const cameraOrigin = (position: number, extent: number, max: number) =>
  Math.round(Math.max(-PAD + 4, Math.min(max + PAD - 4 - extent, position - extent / 2)));
