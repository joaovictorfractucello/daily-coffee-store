import "server-only";
import { getPaymentGateway } from "@/server/lib/payment/get-payment-gateway";
import { logPaymentEvent } from "@/server/lib/payment-log";
import {
  paymentRepository,
  type WebhookEventRecord,
} from "@/server/repositories/payment.repository";
import type { AsaasWebhookEvent } from "@/server/validators/asaas-webhook.validator";
import { canTransition } from "./order-status";

// Eventos tratados. Pix pago chega como RECEIVED; cartão chega como CONFIRMED (e RECEIVED dias
// depois, quando o dinheiro fica disponível): os dois contam como pago.
const eventKinds = {
  PAYMENT_RECEIVED: "paid",
  PAYMENT_CONFIRMED: "paid",
  PAYMENT_OVERDUE: "overdue",
  PAYMENT_DELETED: "deleted",
} as const;

type EventKind = (typeof eventKinds)[keyof typeof eventKinds];

export type WebhookOutcome =
  | "paid"
  | "cancelled"
  | "attempt_closed"
  | "duplicate"
  | "other_environment"
  | "ignored";

type PaymentWithOrder = NonNullable<
  Awaited<ReturnType<typeof paymentRepository.findByAsaasId>>
>;

function eventKind(type: string): EventKind | undefined {
  return eventKinds[type as keyof typeof eventKinds];
}

function toRecord(event: AsaasWebhookEvent): WebhookEventRecord {
  return {
    eventId: event.id,
    type: event.event,
    payload: {
      event: event.event,
      payment: {
        id: event.payment.id,
        status: event.payment.status ?? null,
        value: event.payment.value,
        billingType: event.payment.billingType ?? null,
        externalReference: event.payment.externalReference ?? null,
      },
    },
  };
}

function ignore(
  event: AsaasWebhookEvent,
  reason: string,
  orderId?: string,
): WebhookOutcome {
  logPaymentEvent("webhook_ignored", {
    eventType: event.event,
    orderId,
    reason,
  });
  return "ignored";
}

// Melhor esforço: com o pedido pago, outra tentativa pendente não pode continuar pagável.
async function closeOtherPendingAttempts(orderId: string) {
  const pending = await paymentRepository.listPending(orderId);
  for (const attempt of pending) {
    try {
      const result = await getPaymentGateway().deleteCharge(
        attempt.asaasPaymentId,
      );
      if (result === "deleted") {
        await paymentRepository.recordDeleted(
          {
            eventId: `internal:closed-after-paid:${attempt.id}`,
            type: "INTERNAL_CLOSED_AFTER_PAID",
            payload: { paymentId: attempt.id },
          },
          attempt.id,
        );
      }
    } catch {
      // O evento de pago já foi registrado; a tentativa que sobrou é removida pelo vencimento.
    }
  }
}

async function handlePaid(event: AsaasWebhookEvent, payment: PaymentWithOrder) {
  const { order } = payment;
  const amountMatches =
    Math.round(event.payment.value * 100) === payment.amountInCents;
  const result = await paymentRepository.recordPaid(toRecord(event), {
    paymentId: payment.id,
    orderId: order.id,
    markOrderPaid: amountMatches && canTransition(order, "PAID", "SYSTEM"),
  });
  if (result.duplicate) return "duplicate";
  if (!amountMatches) return ignore(event, "amount_mismatch", order.id);

  if (result.orderMarkedPaid) {
    logPaymentEvent("order_paid", { orderId: order.id, paymentId: payment.id });
    await closeOtherPendingAttempts(order.id);
    return "paid";
  }

  // O pedido não estava aguardando (relido: outro evento pode ter mudado o status agora há pouco).
  const { status } = await paymentRepository.findOrderStatus(order.id);
  if (status === "CANCELLED") {
    logPaymentEvent("payment_on_cancelled_order", {
      orderId: order.id,
      paymentId: payment.id,
    });
    return "ignored";
  }
  // A mesma cobrança avisando de novo (cartão: CONFIRMED e depois RECEIVED) não é problema.
  if (payment.status === "CONFIRMED") return "duplicate";
  logPaymentEvent("duplicate_payment", {
    orderId: order.id,
    paymentId: payment.id,
  });
  return "ignored";
}

// Vencida: apaga a cobrança no Asaas antes de cancelar, porque o QR do Pix continua pagável depois
// do vencimento. Se o Asaas não deixar apagar (já foi paga), não cancela e espera o evento de pago.
async function handleOverdue(
  event: AsaasWebhookEvent,
  payment: PaymentWithOrder,
) {
  const { order } = payment;
  if (
    payment.status !== "PENDING" ||
    !canTransition(order, "CANCELLED", "SYSTEM")
  ) {
    return ignore(event, "stale_overdue", order.id);
  }
  const deletion = await getPaymentGateway().deleteCharge(
    payment.asaasPaymentId,
  );
  if (deletion === "refused")
    return ignore(event, "overdue_delete_refused", order.id);

  const result = await paymentRepository.recordExpired(toRecord(event), {
    paymentId: payment.id,
    orderId: order.id,
  });
  if (result.duplicate) return "duplicate";
  if (!result.orderCancelled) return "attempt_closed";
  logPaymentEvent("order_cancelled", {
    orderId: order.id,
    paymentId: payment.id,
  });
  return "cancelled";
}

async function handleDeleted(
  event: AsaasWebhookEvent,
  payment: PaymentWithOrder,
) {
  const result = await paymentRepository.recordDeleted(
    toRecord(event),
    payment.id,
  );
  return result.duplicate ? "duplicate" : "attempt_closed";
}

export const paymentWebhookService = {
  // Fonte única do status PAID. Nunca lança erro por causa do conteúdo do evento: o controller
  // responde 200, e só uma falha passageira (banco, Asaas fora do ar) vira erro para o Asaas
  // reenviar. Responder outra coisa a um evento estranho pausaria a fila inteira.
  async handle(event: AsaasWebhookEvent): Promise<WebhookOutcome> {
    const kind = eventKind(event.event);
    if (!kind) return ignore(event, "unhandled_event");

    const payment = await paymentRepository.findByAsaasId(event.payment.id);
    if (!payment) {
      // A conta do Asaas é uma só para todos os ambientes: a cobrança de outro ambiente não está
      // neste banco. Nada é guardado. Se o pedido for daqui, é uma cobrança órfã (log).
      const orderId = event.payment.externalReference;
      if (orderId && (await paymentRepository.orderExists(orderId))) {
        return ignore(event, "unknown_charge_for_order", orderId);
      }
      return "other_environment";
    }

    if (kind === "paid") return handlePaid(event, payment);
    if (kind === "overdue") return handleOverdue(event, payment);
    return handleDeleted(event, payment);
  },
};
