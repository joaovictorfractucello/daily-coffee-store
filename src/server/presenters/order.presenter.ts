import "server-only";
import type {
  Order,
  OrderItem,
  OrderStatusHistory,
  Payment,
} from "@/generated/prisma/client";
import { formatCep } from "@/lib/address-schemas";
import { formatOrderCode } from "@/lib/checkout-schemas";
import { paymentDeadline } from "@/lib/payment-window";

type OrderWithDetails = Order & {
  items: (OrderItem & { product: { imageUrl: string } })[];
  payments: Payment[];
  statusHistory: OrderStatusHistory[];
};

type OrderSummary = Order & { items: Pick<OrderItem, "quantity">[] };

// Tentativa que a tela mostra: a pendente, se houver; senão a mais recente.
function currentPayment(payments: Payment[]) {
  const payment =
    payments.find((attempt) => attempt.status === "PENDING") ?? payments[0];
  if (!payment) return null;
  return {
    method: payment.method,
    status: payment.status,
    invoiceUrl: payment.status === "PENDING" ? payment.invoiceUrl : null,
    pix:
      payment.status === "PENDING" &&
      payment.pixPayload &&
      payment.pixQrCodeImage
        ? {
            payload: payment.pixPayload,
            qrCodeImage: payment.pixQrCodeImage,
            expiresAt: payment.pixExpiresAt?.toISOString() ?? null,
          }
        : null,
  };
}

function presentDeliveryAddress(order: Order) {
  if (order.fulfillmentType !== "DELIVERY" || !order.deliveryCep) return null;
  return {
    cep: formatCep(order.deliveryCep),
    street: order.deliveryStreet,
    number: order.deliveryNumber,
    complement: order.deliveryComplement,
    neighborhood: order.deliveryNeighborhood,
    city: order.deliveryCity,
    state: order.deliveryState,
  };
}

// Só o que a tela usa: sem ids internos, userId, ids do Asaas ou a chave do checkout.
export const presentOrder = (order: OrderWithDetails) => ({
  code: formatOrderCode(order.number),
  status: order.status,
  fulfillmentType: order.fulfillmentType,
  subtotalInCents: order.subtotalInCents,
  deliveryFeeInCents: order.deliveryFeeInCents,
  totalInCents: order.totalInCents,
  createdAt: order.createdAt.toISOString(),
  paidAt: order.paidAt?.toISOString() ?? null,
  // Até quando o pedido pode ser pago; só importa enquanto aguarda pagamento.
  payBy: paymentDeadline(order.createdAt).toISOString(),
  deliveryAddress: presentDeliveryAddress(order),
  items: order.items.map((item) => ({
    productId: item.productId,
    name: item.productName,
    imageUrl: item.product.imageUrl,
    unitPriceInCents: item.unitPriceInCents,
    quantity: item.quantity,
    lineTotalInCents: item.unitPriceInCents * item.quantity,
  })),
  timeline: order.statusHistory.map((entry) => ({
    status: entry.toStatus,
    at: entry.createdAt.toISOString(),
  })),
  payment: currentPayment(order.payments),
});

export const presentOrderSummary = (order: OrderSummary) => ({
  code: formatOrderCode(order.number),
  status: order.status,
  fulfillmentType: order.fulfillmentType,
  totalInCents: order.totalInCents,
  itemCount: order.items.reduce((total, item) => total + item.quantity, 0),
  createdAt: order.createdAt.toISOString(),
});

export type PublicOrder = ReturnType<typeof presentOrder>;
export type PublicOrderSummary = ReturnType<typeof presentOrderSummary>;
