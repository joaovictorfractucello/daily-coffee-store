import Image from "next/image";
import { checkoutCopy } from "@/data/copy";
import { formatPrice } from "@/lib/format";

type OrderSummaryCardProps = {
  lines: {
    id: string;
    name: string;
    imageUrl: string;
    quantity: number;
    lineTotalInCents: number;
  }[];
  itemCount: number;
  subtotalInCents: number;
  // Já formatado: pode ser um valor, "Sem taxa" ou o aviso de que falta o endereço.
  deliveryLabel: string;
  totalInCents: number;
};

const rowClass = "flex items-baseline justify-between gap-4";

// "Seu pedido": o que está sendo comprado e quanto custa. O mesmo card no checkout e na página
// do pedido.
export function OrderSummaryCard({
  lines,
  itemCount,
  subtotalInCents,
  deliveryLabel,
  totalInCents,
}: OrderSummaryCardProps) {
  const copy = checkoutCopy.summary;

  return (
    <aside
      aria-labelledby="order-summary-title"
      className="rounded-[1.75rem] bg-surface p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="order-summary-title" className="text-[1.0625rem] font-semibold">
          {copy.title}
        </h2>
        <span className="text-sm text-ink-soft">
          {copy.itemCount(itemCount)}
        </span>
      </div>

      <ul className="mt-4 flex flex-col gap-3.5">
        {lines.map((line) => (
          <li key={line.id} className="flex items-center gap-3">
            <span className="relative size-12 shrink-0 overflow-hidden rounded-[8px] bg-muted">
              <Image
                src={line.imageUrl}
                alt=""
                fill
                sizes="48px"
                className="object-cover"
              />
            </span>
            <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug">
              <span className="block truncate font-semibold">{line.name}</span>
              <span className="text-sm text-ink-soft tabular-nums">
                {copy.quantity(line.quantity)}
              </span>
            </span>
            <span className="text-[0.9375rem] font-semibold tabular-nums">
              {formatPrice(line.lineTotalInCents)}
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
          <dd className="tabular-nums">{deliveryLabel}</dd>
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
