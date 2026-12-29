import { describe, it, expect } from "vitest";
import { findPromo, normPromo, priceAfterPromo } from "@/lib/promo";

describe("promo codes", () => {
  it("accepts TOURIST20 typed any way", () => {
    expect(normPromo(" tourist 20 ")).toBe("TOURIST20");
    expect(findPromo("tourist20")?.amountOff).toBe(20);
    expect(findPromo("Tourist20")?.appliesTo).toBe("monthly");
  });
  it("rejects unknown codes", () => {
    expect(findPromo("TOURIST2")).toBeNull();
    expect(findPromo("")).toBeNull();
    expect(findPromo(undefined)).toBeNull();
  });
  it("takes $20 off and never makes a pass free", () => {
    const p = findPromo("TOURIST20");
    expect(priceAfterPromo(160, p)).toBe(140);
    expect(priceAfterPromo(160, null)).toBe(160);
    expect(priceAfterPromo(15, p)).toBe(1);
  });
});
