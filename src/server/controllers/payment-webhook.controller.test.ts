import { beforeEach, describe, expect, it, vi } from "vitest";
import { logSecurityEvent } from "@/server/lib/security-log";
import { paymentWebhookService } from "@/server/services/payment-webhook.service";
import {
  isValidWebhookToken,
  paymentWebhookController,
} from "./payment-webhook.controller";

const TOKEN = "token-do-webhook-com-mais-de-32-caracteres";

vi.mock("@/env", () => ({
  env: { ASAAS_WEBHOOK_TOKEN: "token-do-webhook-com-mais-de-32-caracteres" },
}));
vi.mock("@/server/lib/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/server/lib/payment-log", () => ({ logPaymentEvent: vi.fn() }));
vi.mock("@/server/services/payment-webhook.service", () => ({
  paymentWebhookService: { handle: vi.fn() },
}));

const validEvent = {
  id: "evt_1",
  event: "PAYMENT_RECEIVED",
  payment: { id: "pay_1", value: 28, externalReference: "order-1" },
};

function webhookRequest(body: unknown, token: string | null = TOKEN) {
  return new Request("http://localhost/api/webhooks/asaas", {
    method: "POST",
    headers: token ? { "asaas-access-token": token } : {},
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("isValidWebhookToken", () => {
  it("accepts the configured token", () => {
    expect(isValidWebhookToken(TOKEN, TOKEN)).toBe(true);
  });

  it("refuses a wrong token, even with a different length, without throwing", () => {
    expect(isValidWebhookToken("curto", TOKEN)).toBe(false);
    expect(isValidWebhookToken(`${TOKEN}x`, TOKEN)).toBe(false);
  });

  it("refuses everything when no token is configured (fails closed)", () => {
    expect(isValidWebhookToken(TOKEN, undefined)).toBe(false);
    expect(isValidWebhookToken(null, TOKEN)).toBe(false);
  });
});

describe("paymentWebhookController.receive", () => {
  it("answers 401 and logs a request without the right token", async () => {
    const response = await paymentWebhookController.receive(
      webhookRequest(validEvent, "token-errado"),
    );

    expect(response.status).toBe(401);
    expect(logSecurityEvent).toHaveBeenCalledWith(
      "webhook_unauthorized",
      expect.anything(),
    );
    expect(paymentWebhookService.handle).not.toHaveBeenCalled();
  });

  it("hands a valid event to the service and answers exactly 200", async () => {
    const response = await paymentWebhookController.receive(
      webhookRequest(validEvent),
    );

    expect(response.status).toBe(200);
    expect(paymentWebhookService.handle).toHaveBeenCalledWith(
      expect.objectContaining({ id: "evt_1", event: "PAYMENT_RECEIVED" }),
    );
  });

  it("answers 200 to an unexpected body, so Asaas does not pause the queue", async () => {
    const response = await paymentWebhookController.receive(
      webhookRequest("{nope"),
    );

    expect(response.status).toBe(200);
    expect(paymentWebhookService.handle).not.toHaveBeenCalled();
  });
});
