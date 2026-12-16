import { CaretRight } from "@phosphor-icons/react/ssr";
import Image from "next/image";
import Link from "next/link";
import {
  emptyStateScreenClass,
  StateIllustration,
} from "@/components/StateIllustration";
import { ordersCopy as copy } from "@/data/copy";
import { formatOrderName } from "@/lib/checkout-schemas";
import { formatPrice } from "@/lib/format";
import { menuLink, orderLink } from "@/lib/links";
import type { PublicOrderSummary } from "@/server/presenters/order.presenter";
import { formatOrderDateTime } from "./order-format";
import { OrderStatusBadge } from "./OrderStatusBadge";

export function OrderList({ orders }: { orders: PublicOrderSummary[] }) {
  if (orders.length === 0) {
    return (
      <div
        className={`flex flex-col items-center px-6 py-8 text-center ${emptyStateScreenClass.tall}`}
      >
        <StateIllustration name="ordersEmpty" />
        <p className="mt-5 text-lg font-bold">{copy.emptyTitle}</p>
        <p className="mt-1 max-w-xs text-sm text-ink-soft">{copy.emptyText}</p>
        <Link
          href={menuLink}
          className="button button-accent mt-6 w-full sm:w-auto"
        >
          {copy.seeMenu}
        </Link>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {orders.map((order) => (
        <li key={order.code}>
          <Link
            href={orderLink(order.code)}
            className="flex items-center gap-3 rounded-[1rem] bg-surface p-4 transition-colors duration-150 hover:bg-white"
          >
            <Image
              src="/images/icones/pedido-sacola.webp"
              alt=""
              width={64}
              height={64}
              className="size-16 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold tabular-nums">
                  {formatOrderName(order.code)}
                </span>
                <OrderStatusBadge status={order.status} />
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                {formatOrderDateTime(order.createdAt)} ·{" "}
                {copy.items(order.itemCount)} ·{" "}
                {copy.fulfillment[order.fulfillmentType]}
              </p>
            </div>
            <span className="text-[0.9375rem] font-bold tabular-nums">
              {formatPrice(order.totalInCents)}
            </span>
            <CaretRight
              aria-hidden="true"
              size={18}
              className="shrink-0 text-ink-soft"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
