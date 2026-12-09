import Image from "next/image";
import { checkoutCopy } from "@/data/copy";
import { formatPrice } from "@/lib/format";
import type { CheckoutLine } from "./use-checkout-cart";

type CheckoutSummaryProps = {
  lines: CheckoutLine[];
  subtotalInCents: number;
  // null: entrega escolhida, mas ainda sem endereço.
  deliveryFeeInCents: number | null;
  fulfillment: "DELIVERY" | "PICKUP";
  totalInCents: number;
  itemCount: number;
};

const rowClass = "flex items-baseline justify-between gap-4";

// "Seu pedido", no topo do checkout: o que está sendo comprado e quanto custa, antes de preencher.
export function CheckoutSummary({
  lines,
  subtotalInCents,
  deliveryFeeInCents,
  fulfillment,
  totalInCents,
  itemCount,
}: CheckoutSummaryProps) {
  const copy = checkoutCopy.summary;

  return (
    <aside
      aria-labelledby="checkout-summary-title"
      className="rounded-[1.75rem] bg-muted/50 p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="checkout-summary-title"
          className="text-[1.0625rem] font-semibold"
        >
          {copy.title}
        </h2>
        <span className="text-sm text-ink-soft">
          {copy.itemCount(itemCount)}
        </span>
      </div>

      <ul className="mt-4 flex flex-col gap-3.5">
        {lines.map(({ product, quantity }) => (
          <li key={product.id} className="flex items-center gap-3">
            <span className="relative size-12 shrink-0 overflow-hidden rounded-[8px] bg-muted">
              <Image
                src={product.imageUrl}
                alt=""
                fill
                sizes="48px"
                className="object-cover"
              />
            </span>
            <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug">
              <span className="block truncate font-semibold">
                {product.name}
              </span>
              <span className="text-sm text-ink-soft tabular-nums">
                {copy.quantity(quantity)}
              </span>
            </span>
            <span className="text-[0.9375rem] font-semibold tabular-nums">
              {formatPrice(product.priceInCents * quantity)}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-5 flex flex-col gap-2.5 border-t border-line pt-4 text-sm">
        <div className={rowClass}>
          <dt className="text-ink-soft">{copy.subtotal}</dt>
          <dd className="tabular-nums">{formatPrice(subtotalInCents)}</dd>
        </div>
        <div className={rowClass}>
          <dt className="text-ink-soft">{copy.delivery}</dt>
          <dd className="tabular-nums">
            {fulfillment === "PICKUP"
              ? copy.pickupFree
              : deliveryFeeInCents === null
                ? copy.deliveryPending
                : formatPrice(deliveryFeeInCents)}
          </dd>
        </div>
      </dl>

      <dl className={`${rowClass} mt-4 border-t border-line pt-4`}>
        <dt className="text-[0.9375rem]">{copy.total}</dt>
        <dd className="text-xl font-bold tabular-nums">
          {formatPrice(totalInCents)}
        </dd>
      </dl>
    </aside>
  );
}
