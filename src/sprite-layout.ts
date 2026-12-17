// The exporter and browser use the same frame numbers. East is 0, south is 4.
export const directions = 16;
export const idleFrame = 0,
  leftStep = 1,
  rightStep = 2,
  windup = 3,
  strike = 4;
export const gait = [idleFrame, leftStep, idleFrame, rightStep] as const;
export const dazedFrame = 5,
  brace = 6,
  rushLeft = 7,
  rushRight = 8;

// Players have three poses. Each zombie adds a windup and a hit. Only the
// last zombie has a daze, then three poses locked to a horizontal or vertical lane.
// Consecutive pairs hold the regular frame and its damage flash.
export function frameId(kind: number, pose: number, angle: number, hit: boolean) {
  const row = kind < 0 ? (-kind - 1) * 3 : 6 + kind * 5;
  const slot =
    pose < brace
      ? (row + pose) * directions + angle
      : (row + brace) * directions + (pose - brace) * 4 + (angle >> 2);
  return slot * 2 + Number(hit);
}
