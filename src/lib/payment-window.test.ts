import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  isPaymentWindowOver,
  paymentDeadline,
  remainingFraction,
} from "./payment-window";

const createdAt = new Date("2026-12-04T12:00:00Z");

describe("payment window", () => {
  it("gives 5 minutes from the moment the order was created", () => {
    expect(paymentDeadline(createdAt).toISOString()).toBe(
      "2026-12-04T12:05:00.000Z",
    );
  });

  it("is over exactly at the deadline, not before", () => {
    expect(
      isPaymentWindowOver(createdAt, new Date("2026-12-04T12:04:59.999Z")),
    ).toBe(false);
    expect(
      isPaymentWindowOver(createdAt, new Date("2026-12-04T12:05:00Z")),
    ).toBe(true);
  });

  it("formats the countdown, rounding up and never below zero", () => {
    expect(formatCountdown(300_000)).toBe("5:00");
    expect(formatCountdown(61_001)).toBe("1:02");
    expect(formatCountdown(1)).toBe("0:01");
    expect(formatCountdown(-5_000)).toBe("0:00");
  });

  it("keeps the remaining fraction between 0 and 1", () => {
    expect(remainingFraction(150_000)).toBe(0.5);
    expect(remainingFraction(900_000)).toBe(1);
    expect(remainingFraction(-1)).toBe(0);
  });
});
