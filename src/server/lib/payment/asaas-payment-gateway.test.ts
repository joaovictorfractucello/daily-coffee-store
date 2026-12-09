import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CustomerRejectedError,
  PaymentCustomerNotFoundError,
  PaymentUnavailableError,
} from "@/server/errors/payment.errors";
import { AsaasPaymentGateway, todayInSaoPaulo } from "./asaas-payment-gateway";

const API_URL = "https://api-sandbox.asaas.com/v3";
const CPF = "52998224725";

const gateway = new AsaasPaymentGateway(API_URL, "$aact_hmlg_test", true);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function mockFetch(...responses: Response[]) {
  const spy = vi.spyOn(globalThis, "fetch");
  for (const response of responses) spy.mockResolvedValueOnce(response);
  return spy;
}

function requestBody(spy: ReturnType<typeof mockFetch>, call = 0) {
  return JSON.parse(String(spy.mock.calls[call][1]?.body));
}

const charge = {
  id: "pay_123",
  invoiceUrl: "https://sandbox.asaas.com/i/abc",
  status: "PENDING",
};

let logError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  logError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createCustomer", () => {
  const customer = {
    name: "Ana",
    email: "ana@example.test",
    phone: "11987654321",
    cpf: CPF,
    userId: "user-1",
  };

  it("sends the customer with notifications off and returns only the id", async () => {
    const spy = mockFetch(
      jsonResponse({ id: "cus_1", cpfCnpj: CPF, name: "Ana" }),
    );

    await expect(gateway.createCustomer(customer)).resolves.toBe("cus_1");

    expect(spy.mock.calls[0][0]).toBe(`${API_URL}/customers`);
    const headers = spy.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers.access_token).toBe("$aact_hmlg_test");
    expect(headers["User-Agent"]).toBeTruthy();
    expect(requestBody(spy)).toEqual({
      name: "Ana",
      cpfCnpj: CPF,
      email: "ana@example.test",
      mobilePhone: "11987654321",
      externalReference: "user-1",
      notificationDisabled: true,
    });
  });

  it("maps a refusal to CustomerRejectedError without logging the CPF", async () => {
    mockFetch(
      jsonResponse(
        {
          errors: [
            { code: "invalid_cpfCnpj", description: `CPF ${CPF} inválido` },
          ],
        },
        400,
      ),
    );

    await expect(gateway.createCustomer(customer)).rejects.toBeInstanceOf(
      CustomerRejectedError,
    );
    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain("invalid_cpfCnpj");
    expect(logged).not.toContain(CPF);
  });

  it("maps a network failure to PaymentUnavailableError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new TypeError("fetch failed"),
    );

    await expect(gateway.createCustomer(customer)).rejects.toBeInstanceOf(
      PaymentUnavailableError,
    );
  });
});

describe("createCharge", () => {
  const newCharge = {
    customerId: "cus_1",
    amountInCents: 1450,
    orderId: "order-1",
    description: "Pedido Daily Coffee",
  };

  it("creates a card charge without fetching the Pix QR", async () => {
    const spy = mockFetch(jsonResponse(charge));

    const created = await gateway.createCharge({
      ...newCharge,
      method: "CREDIT_CARD",
    });

    expect(created).toEqual({
      id: "pay_123",
      invoiceUrl: charge.invoiceUrl,
      pix: null,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(requestBody(spy)).toMatchObject({
      customer: "cus_1",
      billingType: "CREDIT_CARD",
      value: 14.5,
      externalReference: "order-1",
    });
    expect(requestBody(spy)).not.toHaveProperty("callback");
  });

  it("sends the return URL only when given", async () => {
    const spy = mockFetch(jsonResponse(charge));

    await gateway.createCharge({
      ...newCharge,
      method: "CREDIT_CARD",
      successUrl: "https://loja.example/conta/pedidos/DC-000001",
    });

    expect(requestBody(spy).callback).toEqual({
      successUrl: "https://loja.example/conta/pedidos/DC-000001",
      autoRedirect: true,
    });
  });

  it("fetches the Pix QR once and parses the expiration in Brasília time", async () => {
    const spy = mockFetch(
      jsonResponse(charge),
      jsonResponse({
        encodedImage: "iVBORw0KGgo=",
        payload: "00020101021226820014br.gov.bcb.pix",
        expirationDate: "2026-11-28 23:59:59",
      }),
    );

    const created = await gateway.createCharge({ ...newCharge, method: "PIX" });

    expect(spy.mock.calls[1][0]).toBe(`${API_URL}/payments/pay_123/pixQrCode`);
    expect(created.pix).toEqual({
      payload: "00020101021226820014br.gov.bcb.pix",
      qrCodeImage: "iVBORw0KGgo=",
      expiresAt: new Date("2026-11-29T02:59:59.000Z"),
    });
  });

  it("deletes the charge when the Pix QR cannot be fetched", async () => {
    const spy = mockFetch(
      jsonResponse(charge),
      jsonResponse({ errors: [{ code: "pix_key_missing" }] }, 500),
      jsonResponse({ deleted: true, id: "pay_123" }),
    );

    await expect(
      gateway.createCharge({ ...newCharge, method: "PIX" }),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
    expect(spy.mock.calls[2][0]).toBe(`${API_URL}/payments/pay_123`);
    expect(spy.mock.calls[2][1]?.method).toBe("DELETE");
  });

  it("refuses an invoice URL outside the Asaas domain", async () => {
    mockFetch(
      jsonResponse({ ...charge, invoiceUrl: "https://evil.example/i/abc" }),
    );

    await expect(
      gateway.createCharge({ ...newCharge, method: "CREDIT_CARD" }),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
  });

  it("reports a customer that no longer exists at Asaas", async () => {
    mockFetch(jsonResponse({ errors: [{ code: "invalid_customer" }] }, 400));

    await expect(
      gateway.createCharge({ ...newCharge, method: "PIX" }),
    ).rejects.toBeInstanceOf(PaymentCustomerNotFoundError);
  });
});

describe("deleteCharge", () => {
  it("returns deleted, also when the charge no longer exists", async () => {
    mockFetch(
      jsonResponse({ deleted: true, id: "pay_123" }),
      jsonResponse({}, 404),
    );

    await expect(gateway.deleteCharge("pay_123")).resolves.toBe("deleted");
    await expect(gateway.deleteCharge("pay_123")).resolves.toBe("deleted");
  });

  it("returns refused when Asaas does not allow it (already paid)", async () => {
    mockFetch(jsonResponse({ errors: [{ code: "invalid_action" }] }, 400));

    await expect(gateway.deleteCharge("pay_123")).resolves.toBe("refused");
  });

  it("throws when Asaas is unavailable, so the caller does not assume it was deleted", async () => {
    mockFetch(jsonResponse({}, 503));

    await expect(gateway.deleteCharge("pay_123")).rejects.toBeInstanceOf(
      PaymentUnavailableError,
    );
  });
});

describe("confirmSandboxCharge", () => {
  it("calls the sandbox confirmation", async () => {
    const spy = mockFetch(jsonResponse({}));

    await gateway.confirmSandboxCharge("pay_123");

    expect(spy.mock.calls[0][0]).toBe(
      `${API_URL}/sandbox/payment/pay_123/confirm`,
    );
  });

  it("never runs outside the sandbox", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const production = new AsaasPaymentGateway(
      "https://api.asaas.com/v3",
      "$aact_prod_test",
      false,
    );

    await expect(
      production.confirmSandboxCharge("pay_123"),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("todayInSaoPaulo", () => {
  it("uses the São Paulo date, not the UTC date", () => {
    expect(todayInSaoPaulo(new Date("2026-11-28T01:30:00Z"))).toBe(
      "2026-11-27",
    );
    expect(todayInSaoPaulo(new Date("2026-11-28T12:00:00Z"))).toBe(
      "2026-11-28",
    );
  });
});
