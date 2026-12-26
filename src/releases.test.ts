import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RELEASES, VERSION, shortStamp } from "./releases";

describe("releases", () => {
  it("phiên bản khớp package.json và mục mới nhất", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
    expect(VERSION).toBe(pkg.version);
    expect(RELEASES[0].version).toBe(VERSION);
  });
  it("số phiên bản dạng a.b.c, mới nhất đứng đầu, không trùng", () => {
    const keys = RELEASES.map((item) => item.version);
    expect(keys.every((key) => /^\d+\.\d+\.\d+$/.test(key))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    const num = (key: string) => key.split(".").reduce((sum, part) => sum * 1000 + Number(part), 0);
    expect(keys.map(num)).toEqual([...keys.map(num)].sort((a, b) => b - a));
  });
  it("shortStamp", () => {
    expect(shortStamp(new Date(2026, 11, 26, 11, 7).toISOString())).toBe("26/12 11:07");
    expect(shortStamp("x")).toBe("");
  });
});
