export type ScreenEdge = "left" | "right";

const EDGE = 28;
const OPEN = 56;

/** Ngón tay bắt đầu sát mép trái hoặc mép phải. */
export function swipeEdge(startX: number, width: number): ScreenEdge | null {
  if (startX <= EDGE) return "left";
  if (startX >= width - EDGE) return "right";
  return null;
}

/** Vuốt từ mép vào trong, ngang hơn dọc, thì mở menu đúng phía đó. */
export function openingSwipe(input: {
  startX: number;
  startY: number;
  x: number;
  y: number;
  width: number;
}): ScreenEdge | null {
  const side = swipeEdge(input.startX, input.width);
  if (!side) return null;
  const dx = input.x - input.startX;
  const dy = input.y - input.startY;
  if (Math.abs(dy) > Math.abs(dx)) return null;
  const inward = side === "left" ? dx : -dx;
  if (inward < OPEN) return null;
  return side;
}
