import { MapPin, Storefront } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { OrderSummaryCard } from "@/components/OrderSummaryCard";
import { StateIllustration } from "@/components/StateIllustration";
import { checkoutCopy, ordersCopy as copy } from "@/data/copy";
import { formatPrice } from "@/lib/format";
import { menuLink, paymentLink } from "@/lib/links";
import type { PublicOrder } from "@/server/presenters/order.presenter";
import { formatOrderDateTime, formatOrderTime } from "./order-format";
import { OrderStatusBadge } from "./OrderStatusBadge";

const cardClass = "rounded-[1.75rem] bg-surface p-6";

export function OrderDetail({ order }: { order: PublicOrder }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <OrderStatusBadge status={order.status} />
        <span className="text-sm text-ink-soft">
          {copy.detail.placedAt(formatOrderDateTime(order.createdAt))}
        </span>
      </div>

      {order.status === "AWAITING_PAYMENT" && (
        <section className="flex flex-col gap-4 rounded-[1.5rem] bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="heading-soft text-[1.125rem]">
              {copy.pending.title}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {copy.pending.until(formatOrderTime(order.payBy))}
            </p>
          </div>
          <Link href={paymentLink(order.code)} className="button button-accent">
            {copy.pending.resume}
          </Link>
        </section>
      )}

      {order.status === "CANCELLED" && (
        <section className="flex flex-col items-center rounded-[1.5rem] bg-surface px-5 py-8 text-center">
          <StateIllustration name="linkExpired" />
          <h2 className="mt-4 heading-soft text-[1.25rem]">
            {copy.cancelled.title}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-ink-soft">
            {copy.cancelled.text}
          </p>
          <Link href={menuLink} className="button button-accent mt-5">
            {copy.cancelled.again}
          </Link>
        </section>
      )}

      {order.status === "PAID" && (
        <section
          role="status"
          className="flex flex-col items-center rounded-[1.5rem] bg-surface px-5 py-8 text-center"
        >
          <StateIllustration name="allSet" />
          <h2 className="mt-4 heading-soft text-[1.375rem]">
            {copy.paid.title}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-ink-soft">
            {copy.paid.text}
          </p>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <OrderSummaryCard
          lines={order.items.map((item) => ({ ...item, id: item.productId }))}
          itemCount={order.items.reduce(
            (total, item) => total + item.quantity,
            0,
          )}
          subtotalInCents={order.subtotalInCents}
          deliveryLabel={
            order.deliveryFeeInCents === 0
              ? checkoutCopy.summary.pickupFree
              : formatPrice(order.deliveryFeeInCents)
          }
          totalInCents={order.totalInCents}
        />

        <div className="flex flex-col gap-6">
          <section className={cardClass} aria-labelledby="order-receive-title">
            <h2
              id="order-receive-title"
              className="text-[1.0625rem] font-semibold"
            >
              {copy.detail.receiveTitle}
            </h2>
            {order.deliveryAddress ? (
              <p className="mt-3 flex gap-2.5 text-[0.9375rem]">
                <MapPin
                  aria-hidden="true"
                  size={20}
                  className="mt-0.5 shrink-0"
                />
                <span>
                  {order.deliveryAddress.street}, {order.deliveryAddress.number}
                  {order.deliveryAddress.complement
                    ? ` · ${order.deliveryAddress.complement}`
                    : ""}
                  <span className="block text-ink-soft">
                    {order.deliveryAddress.neighborhood},{" "}
                    {order.deliveryAddress.city} - {order.deliveryAddress.state}
                  </span>
                  <span className="block text-ink-soft">
                    CEP {order.deliveryAddress.cep}
                  </span>
                </span>
              </p>
            ) : (
              <p className="mt-3 flex gap-2.5 text-[0.9375rem]">
                <Storefront
                  aria-hidden="true"
                  size={20}
                  className="mt-0.5 shrink-0"
                />
                {copy.detail.pickupAt}
              </p>
            )}
          </section>

          <section className={cardClass} aria-labelledby="order-timeline-title">
            <h2
              id="order-timeline-title"
              className="text-[1.0625rem] font-semibold"
            >
              {copy.detail.timelineTitle}
            </h2>
            <ol className="mt-3 flex flex-col gap-3">
              {order.timeline.map((entry, index) => {
                const isLast = index === order.timeline.length - 1;
                return (
                  <li
                    key={`${entry.status}-${entry.at}`}
                    className="flex items-start gap-3 text-[0.9375rem]"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-2 size-2.5 shrink-0 rounded-full ${isLast ? "bg-accent" : "bg-line"}`}
                    />
                    <span>
                      <span className={isLast ? "font-bold" : ""}>
                        {copy.statuses[entry.status]}
                      </span>
                      <span className="block text-sm text-ink-soft">
                        {formatOrderDateTime(entry.at)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
