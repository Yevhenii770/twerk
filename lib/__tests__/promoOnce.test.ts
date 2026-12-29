import { describe, it, expect, vi, beforeEach } from "vitest";

let rows: { id: number }[] = [];
const where = vi.fn(() => ({ limit: async () => rows }));
vi.mock("@/db", () => ({ db: { select: () => ({ from: () => ({ where }) }) } }));

import { promoAlreadyUsed } from "@/lib/promo";

describe("promo code: once per person", () => {
  beforeEach(() => { rows = []; where.mockClear(); });
  it("first time is allowed", async () => {
    expect(await promoAlreadyUsed("TOURIST20", { email: "a@b.com", phone: "+1 (503) 555-0199" })).toBe(false);
    expect(where).toHaveBeenCalledOnce();
  });
  it("second time (same email or phone already paid with the code) is blocked", async () => {
    rows = [{ id: 7 }];
    expect(await promoAlreadyUsed("TOURIST20", { email: "A@B.com", phone: "5035550199" })).toBe(true);
  });
});
