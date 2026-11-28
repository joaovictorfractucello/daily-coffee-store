import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentUnavailableError } from "@/server/errors/payment.errors";
import { getPaymentGateway } from "@/server/lib/payment/get-payment-gateway";
import type { PaymentGateway } from "@/server/lib/payment/payment-gateway";
import { logPaymentEvent } from "@/server/lib/payment-log";
import { paymentRepository } from "@/server/repositories/payment.repository";
import type { AsaasWebhookEvent } from "@/server/validators/asaas-webhook.validator";
import { paymentWebhookService } from "./payment-webhook.service";

vi.mock("@/server/lib/payment/get-payment-gateway", () => ({
  getPaymentGateway: vi.fn(),
}));
vi.mock("@/server/lib/payment-log", () => ({ logPaymentEvent: vi.fn() }));
vi.mock("@/server/repositories/payment.repository", () => ({
  paymentRepository: {
    findByAsaasId: vi.fn(),
    orderExists: vi.fn(),
    findOrderStatus: vi.fn(),
    listPending: vi.fn(),
    recordPaid: vi.fn(),
    recordExpired: vi.fn(),
    recordDeleted: vi.fn(),
  },
}));

const gateway = {
  isSandbox: true,
  createCustomer: vi.fn(),
  createCharge: vi.fn(),
  deleteCharge: vi.fn(),
  confirmSandboxCharge: vi.fn(),
} satisfies PaymentGateway;

function event(
  type: string,
  overrides: Partial<AsaasWebhookEvent["payment"]> = {},
) {
  return {
    id: "evt_1",
    event: type,
    payment: {
      id: "pay_1",
      status: "RECEIVED",
      value: 28,
      billingType: "PIX",
      externalReference: "order-1",
      ...overrides,
    },
  } satisfies AsaasWebhookEvent;
}

function paymentInDb({
  status = "PENDING",
  orderStatus = "AWAITING_PAYMENT",
}: { status?: string; orderStatus?: string } = {}) {
  return {
    id: "payment-1",
    asaasPaymentId: "pay_1",
    amountInCents: 2800,
    status,
    order: { id: "order-1", status: orderStatus, fulfillmentType: "PICKUP" },
  } as never;
}

const loggedEvents = () =>
  vi.mocked(logPaymentEvent).mock.calls.map(([name]) => name);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getPaymentGateway).mockReturnValue(gateway);
  vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(paymentInDb());
  vi.mocked(paymentRepository.listPending).mockResolvedValue([]);
  vi.mocked(paymentRepository.recordPaid).mockResolvedValue({
    duplicate: false,
    orderMarkedPaid: true,
  });
  vi.mocked(paymentRepository.recordExpired).mockResolvedValue({
    duplicate: false,
    orderCancelled: true,
  });
  vi.mocked(paymentRepository.recordDeleted).mockResolvedValue({
    duplicate: false,
  });
  gateway.deleteCharge.mockResolvedValue("deleted");
});

describe("paid events", () => {
  it.each(["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"])(
    "%s marks the order as paid when the amount matches",
    async (type) => {
      await expect(paymentWebhookService.handle(event(type))).resolves.toBe(
        "paid",
      );

      expect(paymentRepository.recordPaid).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "evt_1", type }),
        { paymentId: "payment-1", orderId: "order-1", markOrderPaid: true },
      );
      expect(loggedEvents()).toContain("order_paid");
    },
  );

  it("stores only the fields it reads (never the whole body)", async () => {
    const withCardToken = {
      ...event("PAYMENT_CONFIRMED"),
      payment: {
        ...event("PAYMENT_CONFIRMED").payment,
        creditCardToken: "tok_secret",
      },
    };

    await paymentWebhookService.handle(withCardToken as AsaasWebhookEvent);

    const [record] = vi.mocked(paymentRepository.recordPaid).mock.calls[0];
    expect(JSON.stringify(record)).not.toContain("tok_secret");
  });

  it("does nothing on a repeated event", async () => {
    vi.mocked(paymentRepository.recordPaid).mockResolvedValue({
      duplicate: true,
      orderMarkedPaid: false,
    });

    await expect(
      paymentWebhookService.handle(event("PAYMENT_RECEIVED")),
    ).resolves.toBe("duplicate");
    expect(paymentRepository.listPending).not.toHaveBeenCalled();
    expect(logPaymentEvent).not.toHaveBeenCalled();
  });

  it("does not mark as paid when the amount differs", async () => {
    vi.mocked(paymentRepository.recordPaid).mockResolvedValue({
      duplicate: false,
      orderMarkedPaid: false,
    });

    await expect(
      paymentWebhookService.handle(event("PAYMENT_RECEIVED", { value: 1 })),
    ).resolves.toBe("ignored");

    expect(
      vi.mocked(paymentRepository.recordPaid).mock.calls[0][1].markOrderPaid,
    ).toBe(false);
    expect(logPaymentEvent).toHaveBeenCalledWith(
      "webhook_ignored",
      expect.objectContaining({ reason: "amount_mismatch" }),
    );
  });

  it("compares cents without float noise (14.1 × 100)", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue({
      ...(paymentInDb() as object),
      amountInCents: 1410,
    } as never);

    await paymentWebhookService.handle(
      event("PAYMENT_RECEIVED", { value: 14.1 }),
    );

    expect(
      vi.mocked(paymentRepository.recordPaid).mock.calls[0][1].markOrderPaid,
    ).toBe(true);
  });

  it("closes the other pending attempts after paying", async () => {
    vi.mocked(paymentRepository.listPending).mockResolvedValue([
      { id: "payment-2", asaasPaymentId: "pay_2" },
    ]);

    await paymentWebhookService.handle(event("PAYMENT_RECEIVED"));

    expect(gateway.deleteCharge).toHaveBeenCalledWith("pay_2");
    expect(paymentRepository.recordDeleted).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: "internal:closed-after-paid:payment-2",
      }),
      "payment-2",
    );
  });

  it("treats the card RECEIVED after CONFIRMED as a repeat, not a double payment", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(
      paymentInDb({ status: "CONFIRMED", orderStatus: "PAID" }),
    );
    vi.mocked(paymentRepository.recordPaid).mockResolvedValue({
      duplicate: false,
      orderMarkedPaid: false,
    });
    vi.mocked(paymentRepository.findOrderStatus).mockResolvedValue({
      status: "PAID",
    });

    await expect(
      paymentWebhookService.handle(event("PAYMENT_RECEIVED")),
    ).resolves.toBe("duplicate");
    expect(loggedEvents()).not.toContain("duplicate_payment");
  });

  it("flags a second charge paid for an order already paid", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(
      paymentInDb({ status: "CANCELLED", orderStatus: "PAID" }),
    );
    vi.mocked(paymentRepository.recordPaid).mockResolvedValue({
      duplicate: false,
      orderMarkedPaid: false,
    });
    vi.mocked(paymentRepository.findOrderStatus).mockResolvedValue({
      status: "PAID",
    });

    await paymentWebhookService.handle(event("PAYMENT_RECEIVED"));

    expect(loggedEvents()).toContain("duplicate_payment");
  });

  it("flags a payment that arrives for a cancelled order", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(
      paymentInDb({ status: "EXPIRED", orderStatus: "CANCELLED" }),
    );
    vi.mocked(paymentRepository.recordPaid).mockResolvedValue({
      duplicate: false,
      orderMarkedPaid: false,
    });
    vi.mocked(paymentRepository.findOrderStatus).mockResolvedValue({
      status: "CANCELLED",
    });

    await paymentWebhookService.handle(event("PAYMENT_RECEIVED"));

    expect(
      vi.mocked(paymentRepository.recordPaid).mock.calls[0][1].markOrderPaid,
    ).toBe(false);
    expect(loggedEvents()).toContain("payment_on_cancelled_order");
  });
});

describe("overdue events", () => {
  it("deletes the charge at Asaas, then expires the attempt and cancels the order", async () => {
    await expect(
      paymentWebhookService.handle(event("PAYMENT_OVERDUE")),
    ).resolves.toBe("cancelled");

    expect(gateway.deleteCharge).toHaveBeenCalledWith("pay_1");
    expect(paymentRepository.recordExpired).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: "evt_1" }),
      { paymentId: "payment-1", orderId: "order-1" },
    );
  });

  it("does not cancel when Asaas refuses to delete (already paid)", async () => {
    gateway.deleteCharge.mockResolvedValue("refused");

    await expect(
      paymentWebhookService.handle(event("PAYMENT_OVERDUE")),
    ).resolves.toBe("ignored");
    expect(paymentRepository.recordExpired).not.toHaveBeenCalled();
  });

  it("lets Asaas retry when it is unavailable", async () => {
    gateway.deleteCharge.mockRejectedValue(new PaymentUnavailableError());

    await expect(
      paymentWebhookService.handle(event("PAYMENT_OVERDUE")),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
  });

  it("does nothing for an overdue that arrives after the payment", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(
      paymentInDb({ status: "CONFIRMED", orderStatus: "PAID" }),
    );

    await expect(
      paymentWebhookService.handle(event("PAYMENT_OVERDUE")),
    ).resolves.toBe("ignored");
    expect(gateway.deleteCharge).not.toHaveBeenCalled();
  });

  it("does not cancel the order for an attempt already replaced", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(
      paymentInDb({ status: "CANCELLED" }),
    );

    await expect(
      paymentWebhookService.handle(event("PAYMENT_OVERDUE")),
    ).resolves.toBe("ignored");
    expect(paymentRepository.recordExpired).not.toHaveBeenCalled();
  });
});

describe("other events", () => {
  it("closes the attempt on PAYMENT_DELETED without touching the order", async () => {
    await expect(
      paymentWebhookService.handle(event("PAYMENT_DELETED")),
    ).resolves.toBe("attempt_closed");
    expect(paymentRepository.recordDeleted).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: "evt_1" }),
      "payment-1",
    );
    expect(paymentRepository.recordExpired).not.toHaveBeenCalled();
  });

  it("ignores event types it does not handle", async () => {
    await expect(
      paymentWebhookService.handle(event("PAYMENT_CREATED")),
    ).resolves.toBe("ignored");
    expect(paymentRepository.findByAsaasId).not.toHaveBeenCalled();
  });

  it("ignores a charge from another environment without storing anything", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(null);
    vi.mocked(paymentRepository.orderExists).mockResolvedValue(false);

    await expect(
      paymentWebhookService.handle(event("PAYMENT_RECEIVED")),
    ).resolves.toBe("other_environment");
    expect(paymentRepository.recordPaid).not.toHaveBeenCalled();
    expect(logPaymentEvent).not.toHaveBeenCalled();
  });

  it("logs an unknown charge that points to an order of this environment", async () => {
    vi.mocked(paymentRepository.findByAsaasId).mockResolvedValue(null);
    vi.mocked(paymentRepository.orderExists).mockResolvedValue(true);

    await expect(
      paymentWebhookService.handle(event("PAYMENT_RECEIVED")),
    ).resolves.toBe("ignored");
    expect(logPaymentEvent).toHaveBeenCalledWith(
      "webhook_ignored",
      expect.objectContaining({
        reason: "unknown_charge_for_order",
        orderId: "order-1",
      }),
    );
  });
});
