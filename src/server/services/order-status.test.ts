import { describe, expect, it } from "vitest";
import type { FulfillmentType, OrderStatus } from "@/generated/prisma/enums";
import { canTransition, type StatusActor } from "./order-status";

const ALL_STATUSES: OrderStatus[] = [
  "AWAITING_PAYMENT",
  "PAID",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "DELIVERED",
  "CANCELLED",
];

// [de, para, quem, tipo do pedido]
const ALLOWED: [OrderStatus, OrderStatus, StatusActor, FulfillmentType][] = [
  ["AWAITING_PAYMENT", "PAID", "SYSTEM", "DELIVERY"],
  ["AWAITING_PAYMENT", "PAID", "SYSTEM", "PICKUP"],
  ["AWAITING_PAYMENT", "CANCELLED", "SYSTEM", "DELIVERY"],
  ["AWAITING_PAYMENT", "CANCELLED", "SYSTEM", "PICKUP"],
  ["PAID", "PREPARING", "ADMIN", "DELIVERY"],
  ["PAID", "PREPARING", "ADMIN", "PICKUP"],
  ["PREPARING", "OUT_FOR_DELIVERY", "ADMIN", "DELIVERY"],
  ["PREPARING", "READY_FOR_PICKUP", "ADMIN", "PICKUP"],
  ["OUT_FOR_DELIVERY", "DELIVERED", "ADMIN", "DELIVERY"],
  ["READY_FOR_PICKUP", "DELIVERED", "ADMIN", "PICKUP"],
];

describe("canTransition", () => {
  it.each(ALLOWED)(
    "allows %s → %s by %s (%s)",
    (from, to, actor, fulfillmentType) => {
      expect(canTransition({ status: from, fulfillmentType }, to, actor)).toBe(
        true,
      );
    },
  );

  it("refuses every transition outside the table", () => {
    const isAllowed = (
      from: OrderStatus,
      to: OrderStatus,
      actor: StatusActor,
      fulfillmentType: FulfillmentType,
    ) =>
      ALLOWED.some(
        ([f, t, a, ft]) =>
          f === from && t === to && a === actor && ft === fulfillmentType,
      );

    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        for (const actor of ["SYSTEM", "ADMIN"] as const) {
          for (const fulfillmentType of ["DELIVERY", "PICKUP"] as const) {
            expect(
              canTransition({ status: from, fulfillmentType }, to, actor),
            ).toBe(isAllowed(from, to, actor, fulfillmentType));
          }
        }
      }
    }
  });

  it("does not let the admin mark as paid or cancel a paid order", () => {
    const awaiting = {
      status: "AWAITING_PAYMENT" as const,
      fulfillmentType: "PICKUP" as const,
    };
    const paid = {
      status: "PAID" as const,
      fulfillmentType: "PICKUP" as const,
    };
    expect(canTransition(awaiting, "PAID", "ADMIN")).toBe(false);
    expect(canTransition(paid, "CANCELLED", "ADMIN")).toBe(false);
  });

  it("keeps delivery and pickup paths apart", () => {
    expect(
      canTransition(
        { status: "PREPARING", fulfillmentType: "PICKUP" },
        "OUT_FOR_DELIVERY",
        "ADMIN",
      ),
    ).toBe(false);
    expect(
      canTransition(
        { status: "PREPARING", fulfillmentType: "DELIVERY" },
        "READY_FOR_PICKUP",
        "ADMIN",
      ),
    ).toBe(false);
  });
});
