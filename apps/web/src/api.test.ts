import { describe, expect, it } from "vitest";
import { toPaise } from "./api";
describe("currency input", () => {
  it("preserves every paise without binary fractional arithmetic", () => {
    expect(toPaise("123.45")).toBe(12345);
    expect(toPaise("0.01")).toBe(1);
    expect(toPaise("999999999.99")).toBe(99999999999);
    expect(toPaise("10.1")).toBe(1010);
  });
  it.each(["0", "-1", "1.001", "NaN", "1e3", " 10", "Infinity"])(
    "rejects invalid input %s",
    (value) => {
      expect(() => toPaise(value)).toThrow();
    },
  );
});
