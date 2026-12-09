import "server-only";
import { ASAAS_SANDBOX_URL } from "@/asaas-environment";
import { env } from "@/env";
import { PaymentUnavailableError } from "@/server/errors/payment.errors";
import { AsaasPaymentGateway } from "./asaas-payment-gateway";
import type { PaymentGateway } from "./payment-gateway";

// Ambiente de testes do Asaas: libera a simulação de pagamento e o aviso com o cartão de teste.
// O env.ts garante que a chave combina com o endereço.
export const isPaymentSandbox = env.ASAAS_API_URL === ASAAS_SANDBOX_URL;

let paymentGateway: PaymentGateway | undefined;

// Na Vercel o env.ts exige a chave; sem ela (local sem configurar), o checkout responde
// "pagamento indisponível" em vez de quebrar.
export function getPaymentGateway(): PaymentGateway {
  if (!env.ASAAS_API_KEY) throw new PaymentUnavailableError();
  paymentGateway ??= new AsaasPaymentGateway(
    env.ASAAS_API_URL,
    env.ASAAS_API_KEY,
    isPaymentSandbox,
  );
  return paymentGateway;
}
