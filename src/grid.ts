export const S = 12,
  COLS = 168,
  ROWS = 120,
  W = COLS * S,
  H = ROWS * S,
  CX = COLS / 2,
  CY = ROWS / 2;

export const coord = (g: number) => g * S + S / 2;
export const grid = (c: number) => Math.floor(c / S);
export const idx = (x: number, y: number) => x + COLS * y;
export const inMap = (x: number, y: number) => x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1;
