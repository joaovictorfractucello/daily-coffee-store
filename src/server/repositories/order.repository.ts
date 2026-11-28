import "server-only";
import type { FulfillmentType, PaymentMethod } from "@/generated/prisma/enums";
import { prisma } from "@/server/lib/prisma";

export type DeliverySnapshot = {
  deliveryCep: string;
  deliveryStreet: string;
  deliveryNumber: string;
  deliveryComplement: string | null;
  deliveryNeighborhood: string;
  deliveryCity: string;
  deliveryState: string;
};

export type NewOrderItem = {
  productId: string;
  productName: string;
  unitPriceInCents: number;
  quantity: number;
};

export type NewPaymentAttempt = {
  asaasPaymentId: string;
  method: PaymentMethod;
  amountInCents: number;
  invoiceUrl: string;
  pixPayload: string | null;
  pixQrCodeImage: string | null;
  pixExpiresAt: Date | null;
};

export type NewOrder = {
  id: string;
  number: number;
  userId: string;
  fulfillmentType: FulfillmentType;
  subtotalInCents: number;
  deliveryFeeInCents: number;
  totalInCents: number;
  customerPhone: string;
  delivery: DeliverySnapshot | null;
  checkoutKey: string;
  items: NewOrderItem[];
  payment: NewPaymentAttempt;
};

// Pedido completo para a página do pedido e para as regras de pagamento.
const orderDetails = {
  items: { orderBy: { productName: "asc" } },
  payments: { orderBy: { createdAt: "desc" } },
  statusHistory: { orderBy: { createdAt: "asc" } },
} as const;

// Toda consulta de pedido filtra pelo dono (userId) na própria query: pedido de outra pessoa
// simplesmente não é encontrado (IDOR).
export const orderRepository = {
  // Reserva o número antes de criar a cobrança, para o código (DC-000123) ir na descrição e no
  // endereço de volta do Asaas. Um número reservado e não usado (Asaas fora do ar) vira só um salto.
  async reserveNumber(): Promise<number> {
    const [row] = await prisma.$queryRaw<{ number: bigint }[]>`
      SELECT nextval(pg_get_serial_sequence('"Order"', 'number')) AS number
    `;
    return Number(row.number);
  },

  // Numa transação: pedido, itens, primeira linha da linha do tempo, tentativa de pagamento e o
  // telefone no cadastro (preenche o próximo checkout).
  create(order: NewOrder) {
    const { items, payment, delivery, ...orderData } = order;
    return prisma.$transaction(async (transaction) => {
      const created = await transaction.order.create({
        data: {
          ...orderData,
          ...delivery,
          status: "AWAITING_PAYMENT",
          items: { create: items },
          statusHistory: { create: { toStatus: "AWAITING_PAYMENT" } },
          payments: { create: payment },
        },
        include: orderDetails,
      });
      await transaction.user.update({
        where: { id: order.userId },
        data: { phone: order.customerPhone },
      });
      return created;
    });
  },

  findOwnedByNumber(userId: string, number: number) {
    return prisma.order.findFirst({
      where: { userId, number },
      include: orderDetails,
    });
  },

  findOwnedByCheckoutKey(userId: string, checkoutKey: string) {
    return prisma.order.findUnique({
      where: { userId_checkoutKey: { userId, checkoutKey } },
      include: orderDetails,
    });
  },

  listByUser(userId: string, take: number) {
    return prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take,
      include: { items: { select: { quantity: true } } },
    });
  },

  addPayment(orderId: string, payment: NewPaymentAttempt) {
    return prisma.payment.create({ data: { ...payment, orderId } });
  },

  // Tira a tentativa da vaga de "pendente" com confere-e-troca: só muda se ainda estava pendente.
  async closePendingPayment(
    paymentId: string,
    status: "CANCELLED" | "EXPIRED",
  ): Promise<boolean> {
    const { count } = await prisma.payment.updateMany({
      where: { id: paymentId, status: "PENDING" },
      data: { status, openSlot: null },
    });
    return count === 1;
  },
};
