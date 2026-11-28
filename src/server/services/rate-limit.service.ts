import "server-only";
import { RateLimitedError } from "@/server/errors/auth.errors";
import { fingerprint, logSecurityEvent } from "@/server/lib/security-log";
import { rateLimitRepository } from "@/server/repositories/rate-limit.repository";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

// Limites da SPEC §5. Por IP + e-mail (força bruta numa conta) e por IP (credential stuffing:
// muitas contas, poucas tentativas em cada). Nenhuma regra bloqueia a conta.
export const rateLimitRules = {
  loginPerAccount: { limit: 5, windowMs: 15 * MINUTE_MS },
  loginPerIp: { limit: 30, windowMs: 15 * MINUTE_MS },
  registerPerIp: { limit: 5, windowMs: HOUR_MS },
  emailPerAddress: { limit: 3, windowMs: HOUR_MS },
  emailPerIp: { limit: 10, windowMs: HOUR_MS },
  tokenPerIp: { limit: 10, windowMs: 15 * MINUTE_MS },
  // Troca de senha logado: por conta, contra quem tenta adivinhar a senha atual numa sessão roubada.
  passwordChangePerUser: { limit: 5, windowMs: 15 * MINUTE_MS },
  // Rota pública que consulta o banco a cada chamada. A tela do carrinho chama uma vez por visita.
  quotePerIp: { limit: 60, windowMs: MINUTE_MS },
  // Rota pública: cada consulta de CEP vai ao ViaCEP.
  cepLookupPerIp: { limit: 30, windowMs: MINUTE_MS },
  // Salvar endereço também consulta o ViaCEP: por conta, para uma sessão não virar proxy de CEP.
  addressWritePerUser: { limit: 30, windowMs: 15 * MINUTE_MS },
  // Criar pedido e nova tentativa de pagamento: cada um cria uma cobrança no Asaas.
  checkoutPerUser: { limit: 10, windowMs: 15 * MINUTE_MS },
  // Simular pagamento (só no sandbox): chama o Asaas, que dispara o webhook.
  paymentSimulationPerUser: { limit: 10, windowMs: HOUR_MS },
} as const;

export type RateLimitRule = keyof typeof rateLimitRules;

// Limpa as janelas vencidas em ~1% das chamadas: evita uma tarefa agendada só para isso.
const CLEANUP_PROBABILITY = 0.01;

export const rateLimitService = {
  // Conta uma tentativa e lança RateLimitedError quando passa do limite.
  async consume(rule: RateLimitRule, identifier: string, now = new Date()) {
    const { limit, windowMs } = rateLimitRules[rule];
    const key = `${rule}:${fingerprint(identifier)}`;
    const window = await rateLimitRepository.increment(
      key,
      now,
      new Date(now.getTime() + windowMs),
    );

    if (Math.random() < CLEANUP_PROBABILITY) {
      await rateLimitRepository.deleteExpired(now);
    }

    if (window.count > limit) {
      logSecurityEvent("rate_limited", { rule });
      const retryAfterMs = new Date(window.resetAt).getTime() - now.getTime();
      throw new RateLimitedError(Math.max(1, Math.ceil(retryAfterMs / 1000)));
    }
  },
};
