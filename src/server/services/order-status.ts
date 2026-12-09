import "server-only";
import type { FulfillmentType, OrderStatus } from "@/generated/prisma/enums";

// Máquina de estados do pedido (SPEC §2). Quem faz cada mudança: o sistema (webhook do Asaas) ou
// o admin (Etapa 7). O admin não marca como pago nem cancela pedido pago.
export type StatusActor = "SYSTEM" | "ADMIN";

type Transition = {
  to: OrderStatus;
  actor: StatusActor;
  // Só vale para este tipo de pedido (sair para entrega x pronto para retirada).
  fulfillment?: FulfillmentType;
};

const transitions: Record<OrderStatus, readonly Transition[]> = {
  AWAITING_PAYMENT: [
    { to: "PAID", actor: "SYSTEM" },
    { to: "CANCELLED", actor: "SYSTEM" },
  ],
  PAID: [{ to: "PREPARING", actor: "ADMIN" }],
  PREPARING: [
    { to: "OUT_FOR_DELIVERY", actor: "ADMIN", fulfillment: "DELIVERY" },
    { to: "READY_FOR_PICKUP", actor: "ADMIN", fulfillment: "PICKUP" },
  ],
  OUT_FOR_DELIVERY: [
    { to: "DELIVERED", actor: "ADMIN", fulfillment: "DELIVERY" },
  ],
  READY_FOR_PICKUP: [
    { to: "DELIVERED", actor: "ADMIN", fulfillment: "PICKUP" },
  ],
  DELIVERED: [],
  CANCELLED: [],
};

type OrderState = { status: OrderStatus; fulfillmentType: FulfillmentType };

// Responde sem lançar erro: o webhook precisa ignorar um evento fora de ordem, e não quebrar.
export function canTransition(
  order: OrderState,
  to: OrderStatus,
  actor: StatusActor,
): boolean {
  return transitions[order.status].some(
    (transition) =>
      transition.to === to &&
      transition.actor === actor &&
      (!transition.fulfillment ||
        transition.fulfillment === order.fulfillmentType),
  );
}
