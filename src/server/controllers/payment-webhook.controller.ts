import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/env";
import { getClientIp } from "@/server/lib/client-ip";
import { logPaymentEvent } from "@/server/lib/payment-log";
import { logSecurityEvent } from "@/server/lib/security-log";
import { paymentWebhookService } from "@/server/services/payment-webhook.service";
import { asaasWebhookSchema } from "@/server/validators/asaas-webhook.validator";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

// Compara por hash: o timingSafeEqual lança erro com tamanhos diferentes, e um token errado
// precisa dar 401, não 500. Sem token configurado, recusa tudo (falha fechado).
export function isValidWebhookToken(
  received: string | null,
  expected: string | undefined,
) {
  if (!received || !expected) return false;
  return timingSafeEqual(sha256(received), sha256(expected));
}

// O Asaas só considera entregue a resposta 200 (201 e 204 contam como falha).
const accepted = () => new Response(null, { status: 200 });

export const paymentWebhookController = {
  async receive(request: Request): Promise<Response> {
    if (
      !isValidWebhookToken(
        request.headers.get("asaas-access-token"),
        env.ASAAS_WEBHOOK_TOKEN,
      )
    ) {
      logSecurityEvent("webhook_unauthorized", { ip: getClientIp(request) });
      return Response.json(
        { error: { code: "UNAUTHORIZED", message: "Não autorizado." } },
        { status: 401 },
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = asaasWebhookSchema.safeParse(body);
    if (!parsed.success) {
      logPaymentEvent("webhook_ignored", { reason: "unexpected_payload" });
      return accepted();
    }

    await paymentWebhookService.handle(parsed.data);
    return accepted();
  },
};
