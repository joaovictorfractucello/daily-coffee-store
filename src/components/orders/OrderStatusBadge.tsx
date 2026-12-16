import { ordersCopy } from "@/data/copy";
import type { PublicOrderSummary } from "@/server/presenters/order.presenter";

type OrderStatus = PublicOrderSummary["status"];

const toneByStatus: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: "bg-accent/12 text-accent",
  PAID: "bg-ink/8 text-ink",
  PREPARING: "bg-ink/8 text-ink",
  OUT_FOR_DELIVERY: "bg-ink/8 text-ink",
  READY_FOR_PICKUP: "bg-ink/8 text-ink",
  DELIVERED: "bg-ink/8 text-ink-soft",
  CANCELLED: "bg-danger/8 text-danger-ink",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${toneByStatus[status]}`}
    >
      {ordersCopy.statuses[status]}
    </span>
  );
}
