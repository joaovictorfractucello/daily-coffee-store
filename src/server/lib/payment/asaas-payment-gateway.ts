import "server-only";
import { z } from "zod";
import {
  CustomerRejectedError,
  PaymentCustomerNotFoundError,
  PaymentUnavailableError,
} from "@/server/errors/payment.errors";
import type {
  CreatedCharge,
  NewCharge,
  NewCustomer,
  PaymentGateway,
  PixDetails,
} from "./payment-gateway";

const TIMEOUT_MS = 10_000;
const USER_AGENT = "DailyCoffee/1.0";

// A fatura (onde o cartão é digitado) só pode ser do próprio Asaas: a pessoa é mandada para lá.
const INVOICE_HOSTS = new Set([
  "sandbox.asaas.com",
  "www.asaas.com",
  "asaas.com",
]);

// Respostas validadas: é dado externo. Cada schema pega só o que usamos. A resposta do cliente traz
// o CPF de volta, e ele não pode ir parar em lugar nenhum.
const customerSchema = z.object({ id: z.string().min(1) });
const chargeSchema = z.object({
  id: z.string().min(1),
  invoiceUrl: z
    .url({ protocol: /^https$/ })
    .refine((url) => INVOICE_HOSTS.has(new URL(url).hostname)),
});
const pixQrCodeSchema = z.object({
  encodedImage: z.string().min(1),
  payload: z.string().min(1),
  // Ex.: "2026-11-28 23:59:59", no horário de Brasília.
  expirationDate: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
});
const errorBodySchema = z.object({
  errors: z.array(z.object({ code: z.string() })),
});

type AsaasResponse = { status: number; payload: unknown };

// Vencimento da cobrança: hoje, no horário de São Paulo.
export function todayInSaoPaulo(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(now);
}

function parseSaoPauloDateTime(value: string): Date {
  return new Date(`${value.replace(" ", "T")}-03:00`);
}

function errorCodes(payload: unknown): string[] {
  const parsed = errorBodySchema.safeParse(payload);
  return parsed.success ? parsed.data.errors.map((error) => error.code) : [];
}

// Só o status e os códigos de erro do Asaas: o corpo pode repetir o CPF ou o nome.
function logFailure(
  operation: string,
  status: number | "network",
  codes: string[] = [],
) {
  console.error(
    JSON.stringify({
      type: "payment_gateway",
      operation,
      status,
      codes,
      at: new Date().toISOString(),
    }),
  );
}

export class AsaasPaymentGateway implements PaymentGateway {
  readonly isSandbox: boolean;

  constructor(
    private readonly apiUrl: string,
    private readonly apiKey: string,
    isSandbox: boolean,
  ) {
    this.isSandbox = isSandbox;
  }

  async createCustomer(customer: NewCustomer): Promise<string> {
    const { status, payload } = await this.request(
      "create_customer",
      "POST",
      "/customers",
      {
        name: customer.name,
        cpfCnpj: customer.cpf,
        email: customer.email,
        mobilePhone: customer.phone,
        externalReference: customer.userId,
        // Quem avisa o cliente é a loja, não o Asaas.
        notificationDisabled: true,
      },
    );
    if (status === 400) {
      logFailure("create_customer", status, errorCodes(payload));
      throw new CustomerRejectedError();
    }
    return this.parseSuccess("create_customer", status, payload, customerSchema)
      .id;
  }

  async createCharge(charge: NewCharge): Promise<CreatedCharge> {
    const { status, payload } = await this.request(
      "create_charge",
      "POST",
      "/payments",
      {
        customer: charge.customerId,
        billingType: charge.method,
        value: charge.amountInCents / 100,
        dueDate: todayInSaoPaulo(),
        description: charge.description,
        externalReference: charge.orderId,
        ...(charge.successUrl && {
          callback: { successUrl: charge.successUrl, autoRedirect: true },
        }),
      },
    );
    if (status === 400 || status === 404) {
      const codes = errorCodes(payload);
      logFailure("create_charge", status, codes);
      if (codes.includes("invalid_customer"))
        throw new PaymentCustomerNotFoundError();
      throw new PaymentUnavailableError();
    }
    const created = this.parseSuccess(
      "create_charge",
      status,
      payload,
      chargeSchema,
    );

    if (charge.method !== "PIX") {
      return { id: created.id, invoiceUrl: created.invoiceUrl, pix: null };
    }
    try {
      const pix = await this.fetchPixDetails(created.id);
      return { id: created.id, invoiceUrl: created.invoiceUrl, pix };
    } catch (error) {
      // Cobrança sem QR não serve para a tela: apaga para não sobrar uma cobrança órfã.
      await this.deleteCharge(created.id).catch(() => undefined);
      throw error;
    }
  }

  async deleteCharge(chargeId: string): Promise<"deleted" | "refused"> {
    const { status, payload } = await this.request(
      "delete_charge",
      "DELETE",
      `/payments/${encodeURIComponent(chargeId)}`,
    );
    if (status === 404) return "deleted";
    if (status === 400) {
      logFailure("delete_charge", status, errorCodes(payload));
      return "refused";
    }
    this.parseSuccess(
      "delete_charge",
      status,
      payload,
      z.object({ deleted: z.literal(true) }),
    );
    return "deleted";
  }

  async confirmSandboxCharge(chargeId: string): Promise<void> {
    if (!this.isSandbox) throw new PaymentUnavailableError();
    const { status, payload } = await this.request(
      "confirm_sandbox_charge",
      "POST",
      `/sandbox/payment/${encodeURIComponent(chargeId)}/confirm`,
    );
    if (status < 200 || status >= 300) {
      logFailure("confirm_sandbox_charge", status, errorCodes(payload));
      throw new PaymentUnavailableError();
    }
  }

  private async fetchPixDetails(chargeId: string): Promise<PixDetails> {
    const { status, payload } = await this.request(
      "get_pix_qr_code",
      "GET",
      `/payments/${encodeURIComponent(chargeId)}/pixQrCode`,
    );
    const pix = this.parseSuccess(
      "get_pix_qr_code",
      status,
      payload,
      pixQrCodeSchema,
    );
    return {
      payload: pix.payload,
      qrCodeImage: pix.encodedImage,
      expiresAt: parseSaoPauloDateTime(pix.expirationDate),
    };
  }

  private parseSuccess<T>(
    operation: string,
    status: number,
    payload: unknown,
    schema: z.ZodType<T>,
  ): T {
    if (status < 200 || status >= 300) {
      logFailure(operation, status, errorCodes(payload));
      throw new PaymentUnavailableError();
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      // Nunca o ZodError: ele carrega os valores recebidos.
      logFailure(operation, status, ["unexpected_response"]);
      throw new PaymentUnavailableError();
    }
    return parsed.data;
  }

  private async request(
    operation: string,
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<AsaasResponse> {
    let response: Response;
    try {
      response = await fetch(`${this.apiUrl}${path}`, {
        method,
        headers: {
          access_token: this.apiKey,
          "User-Agent": USER_AGENT,
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      logFailure(operation, "network");
      throw new PaymentUnavailableError();
    }
    const payload: unknown = await response.json().catch(() => null);
    return { status: response.status, payload };
  }
}
