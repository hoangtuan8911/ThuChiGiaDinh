import { describe, expect, it } from "vitest";
import { openingSwipe } from "./edge";

describe("vuốt mép màn hình", () => {
  it("vuốt từ mép trái vào thì menu bên trái", () => {
    expect(openingSwipe({ startX: 8, startY: 200, x: 90, y: 210, width: 390 })).toBe("left");
  });

  it("vuốt từ mép phải vào thì menu bên phải", () => {
    expect(openingSwipe({ startX: 380, startY: 200, x: 300, y: 190, width: 390 })).toBe("right");
  });

  it("kéo dọc hoặc không từ mép thì không mở", () => {
    expect(openingSwipe({ startX: 8, startY: 200, x: 20, y: 320, width: 390 })).toBeNull();
    expect(openingSwipe({ startX: 120, startY: 200, x: 220, y: 200, width: 390 })).toBeNull();
    expect(openingSwipe({ startX: 8, startY: 200, x: 40, y: 204, width: 390 })).toBeNull();
  });
});
