import Link from "next/link";
import { cartPage } from "@/data/copy";
import { formatPrice } from "@/lib/format";
import { checkoutLink } from "@/lib/links";

const rowClass = "flex items-baseline justify-between gap-4";

// Resumo do carrinho. A taxa depende do endereço (ou é zero na retirada): só o checkout a calcula,
// no servidor. Por isso o total daqui é o dos produtos.
export function CartSummary({ subtotalInCents }: { subtotalInCents: number }) {
  return (
    <aside aria-label={cartPage.summaryTitle} className="lg:sticky lg:top-28">
      <dl className="flex flex-col gap-3 text-[0.9375rem]">
        <div className={`${rowClass} text-ink-soft`}>
          <dt>{cartPage.subtotal}</dt>
          <dd className="tabular-nums">{formatPrice(subtotalInCents)}</dd>
        </div>
        <div className={`${rowClass} text-ink-soft`}>
          <dt>{cartPage.delivery}</dt>
          <dd>{cartPage.deliveryAtCheckout}</dd>
        </div>
        <div className={rowClass}>
          <dt className="text-base font-bold">{cartPage.total}</dt>
          <dd className="text-base font-bold tabular-nums">
            {formatPrice(subtotalInCents)}
          </dd>
        </div>
      </dl>

      {/* No celular o botão fica preso acima da barra de baixo; no desktop, logo depois do total. */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-background px-(--gutter) py-3 lg:static lg:mt-5 lg:px-0 lg:pt-5 lg:pb-0">
        <Link href={checkoutLink} className="button button-accent w-full">
          {cartPage.checkout}
        </Link>
      </div>
    </aside>
  );
}
