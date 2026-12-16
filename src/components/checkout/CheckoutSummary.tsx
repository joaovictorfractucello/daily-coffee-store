import { OrderSummaryCard } from "@/components/OrderSummaryCard";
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

// No topo do checkout: o que está sendo comprado, antes de preencher.
export function CheckoutSummary({
  lines,
  deliveryFeeInCents,
  fulfillment,
  ...totals
}: CheckoutSummaryProps) {
  const copy = checkoutCopy.summary;
  const deliveryLabel =
    fulfillment === "PICKUP"
      ? copy.pickupFree
      : deliveryFeeInCents === null
        ? copy.deliveryPending
        : formatPrice(deliveryFeeInCents);

  return (
    <OrderSummaryCard
      {...totals}
      deliveryLabel={deliveryLabel}
      lines={lines.map(({ product, quantity }) => ({
        id: product.id,
        name: product.name,
        imageUrl: product.imageUrl,
        quantity,
        lineTotalInCents: product.priceInCents * quantity,
      }))}
    />
  );
}
