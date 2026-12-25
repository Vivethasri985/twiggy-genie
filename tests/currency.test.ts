import { expect, it } from "vitest";
import { formatINR, formatReply } from "../src/lib/ui/currency";
it("groups rupees using Indian lakh positions", () => {
  expect(formatINR(2720)).toBe("₹2,720");
  expect(formatINR(100000)).toBe("₹1,00,000");
  expect(formatReply("₹2720, above ₹2,000.")).toBe("₹2,720, above ₹2,000.");
});
