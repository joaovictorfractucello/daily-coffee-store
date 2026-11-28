import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/lib/prisma";

// Evento do webhook a registrar. O payload tem só os campos lidos, nunca o corpo inteiro.
export type WebhookEventRecord = {
  eventId: string;
  type: string;
  payload: Prisma.InputJsonValue;
};

type TransactionClient = Prisma.TransactionClient;

// Registra o evento; devolve false se ele já tinha sido registrado (Asaas reenviou). Usa
// "ON CONFLICT DO NOTHING": capturar o erro de chave duplicada não funciona dentro de uma
// transação no Postgres (o erro aborta a transação inteira).
async function recordEvent(
  transaction: TransactionClient,
  event: WebhookEventRecord,
) {
  const { count } = await transaction.webhookEvent.createMany({
    data: [event],
    skipDuplicates: true,
  });
  return count === 1;
}

// Confere e troca: o status do pedido só muda se ainda for o esperado, e a linha do tempo só
// ganha uma linha quando mudou de fato. Dois eventos ao mesmo tempo nunca gravam a mesma mudança.
async function moveOrderStatus(
  transaction: TransactionClient,
  orderId: string,
  change: { from: "AWAITING_PAYMENT"; to: "PAID" | "CANCELLED" },
) {
  const { count } = await transaction.order.updateMany({
    where: { id: orderId, status: change.from },
    data: {
      status: change.to,
      ...(change.to === "PAID" && { paidAt: new Date() }),
    },
  });
  if (count === 0) return false;
  await transaction.orderStatusHistory.create({
    data: { orderId, fromStatus: change.from, toStatus: change.to },
  });
  return true;
}

export const paymentRepository = {
  findByAsaasId(asaasPaymentId: string) {
    return prisma.payment.findUnique({
      where: { asaasPaymentId },
      include: {
        order: { select: { id: true, status: true, fulfillmentType: true } },
      },
    });
  },

  async orderExists(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true },
    });
    return order !== null;
  },

  findOrderStatus(orderId: string) {
    return prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true },
    });
  },

  listPending(orderId: string) {
    return prisma.payment.findMany({
      where: { orderId, status: "PENDING" },
      select: { id: true, asaasPaymentId: true },
    });
  },

  // Cobrança paga: a tentativa vira CONFIRMED sempre (o dinheiro entrou) e, se permitido, o pedido
  // vira PAID. Tudo numa transação com o registro do evento.
  recordPaid(
    event: WebhookEventRecord,
    target: { paymentId: string; orderId: string; markOrderPaid: boolean },
  ) {
    return prisma.$transaction(async (transaction) => {
      if (!(await recordEvent(transaction, event))) {
        return { duplicate: true, orderMarkedPaid: false };
      }
      await transaction.payment.update({
        where: { id: target.paymentId },
        data: { status: "CONFIRMED", openSlot: null },
      });
      const orderMarkedPaid =
        target.markOrderPaid &&
        (await moveOrderStatus(transaction, target.orderId, {
          from: "AWAITING_PAYMENT",
          to: "PAID",
        }));
      return { duplicate: false, orderMarkedPaid };
    });
  },

  // Cobrança vencida (já apagada no Asaas): a tentativa vira EXPIRED e o pedido é cancelado.
  recordExpired(
    event: WebhookEventRecord,
    target: { paymentId: string; orderId: string },
  ) {
    return prisma.$transaction(async (transaction) => {
      if (!(await recordEvent(transaction, event))) {
        return { duplicate: true, orderCancelled: false };
      }
      const { count } = await transaction.payment.updateMany({
        where: { id: target.paymentId, status: "PENDING" },
        data: { status: "EXPIRED", openSlot: null },
      });
      const orderCancelled =
        count === 1 &&
        (await moveOrderStatus(transaction, target.orderId, {
          from: "AWAITING_PAYMENT",
          to: "CANCELLED",
        }));
      return { duplicate: false, orderCancelled };
    });
  },

  // Cobrança removida (por nós, ao trocar a forma de pagamento, ou no painel do Asaas): só a
  // tentativa muda. O pedido continua aguardando e pode ganhar outra tentativa.
  recordDeleted(event: WebhookEventRecord, paymentId: string) {
    return prisma.$transaction(async (transaction) => {
      if (!(await recordEvent(transaction, event))) return { duplicate: true };
      await transaction.payment.updateMany({
        where: { id: paymentId, status: "PENDING" },
        data: { status: "CANCELLED", openSlot: null },
      });
      return { duplicate: false };
    });
  },
};
