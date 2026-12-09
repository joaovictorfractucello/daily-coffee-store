"use client";

import { Clock } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { useEffect, useState } from "react";
import { paymentCopy as copy } from "@/data/copy";
import { apiRequest } from "@/lib/api-client";
import type { PendingPaymentMarker } from "@/lib/cart";
import { formatOrderName } from "@/lib/checkout-schemas";
import { paymentLink } from "@/lib/links";
import { formatCountdown } from "@/lib/payment-window";
import type { PublicOrder } from "@/server/presenters/order.presenter";
import { useCartStore } from "@/stores/cart-store";

const CHECK_INTERVAL_MS = 15_000;
const MAX_CHECKS = 40;

// Aviso no carrinho enquanto há um pedido aguardando pagamento. Também resolve quem pagou e voltou
// direto para cá (cartão fora da produção): confere o pedido e tira do carrinho o que foi pago.
export function PendingPaymentBanner() {
  const marker = useCartStore((state) => state.pendingPayment);
  return marker ? <Banner key={marker.code} marker={marker} /> : null;
}

function Banner({ marker }: { marker: PendingPaymentMarker }) {
  const closePendingPayment = useCartStore(
    (state) => state.closePendingPayment,
  );
  const [now, setNow] = useState<number | null>(null);
  const { code, payBy } = marker;
  const deadline = Date.parse(payBy);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let checks = 0;

    const check = async () => {
      const result = await apiRequest<{ order: PublicOrder }>(
        "GET",
        `/orders/${code}`,
      );
      if (stopped) return;
      if (result.ok && result.data.order.status !== "AWAITING_PAYMENT") {
        const { status, items } = result.data.order;
        return closePendingPayment(code, status === "CANCELLED" ? [] : items);
      }
      // Sem sessão, ou pedido que não é desta conta: o aviso não tem mais o que mostrar.
      if (!result.ok && (result.status === 401 || result.status === 404)) {
        return closePendingPayment(code);
      }
      checks += 1;
      if (checks >= MAX_CHECKS) return;
      const untilDeadline = deadline - Date.now();
      timer = setTimeout(
        check,
        untilDeadline > 0
          ? Math.min(CHECK_INTERVAL_MS, untilDeadline + 500)
          : CHECK_INTERVAL_MS,
      );
    };

    timer = setTimeout(check, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [code, deadline, closePendingPayment]);

  const millisecondsLeft = now === null ? null : deadline - now;

  return (
    <div className="mb-5 flex w-full flex-col gap-3 rounded-[1rem] border border-line p-4 text-left sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-3">
        <Clock aria-hidden="true" size={22} className="mt-0.5 shrink-0" />
        <span>
          <span className="block font-bold">
            {copy.banner.title(formatOrderName(code))}
          </span>
          <span className="block min-h-5 text-sm text-ink-soft tabular-nums">
            {millisecondsLeft !== null &&
              (millisecondsLeft > 0
                ? copy.banner.timeLeft(formatCountdown(millisecondsLeft))
                : copy.banner.checking)}
          </span>
        </span>
      </p>
      <Link href={paymentLink(code)} className="button button-accent shrink-0">
        {copy.banner.resume}
      </Link>
    </div>
  );
}
