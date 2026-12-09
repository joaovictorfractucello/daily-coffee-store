"use client";

import { ArrowLeft, CircleNotch } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FormMessage } from "@/components/auth/FormFeedback";
import { StateIllustration } from "@/components/StateIllustration";
import { paymentCopy as copy } from "@/data/copy";
import { apiRequest } from "@/lib/api-client";
import { formatOrderName } from "@/lib/checkout-schemas";
import { formatPrice } from "@/lib/format";
import { cartLink, checkoutLink } from "@/lib/links";
import { formatCountdown, remainingFraction } from "@/lib/payment-window";
import type { PublicOrder } from "@/server/presenters/order.presenter";
import { useCartHydrated, useCartStore } from "@/stores/cart-store";
import { PaymentConfirmed } from "./PaymentConfirmed";
import { CardPanel, PixPanel, type SimulateState } from "./payment-panels";
import { usePaymentStatus } from "./use-payment-status";

type PaymentScreenProps = { initialOrder: PublicOrder; isSandbox: boolean };

// Pagamento de um pedido, dentro do checkout: cobrança com cronômetro, depois a confirmação (ou o
// aviso de que o tempo acabou).
export function PaymentScreen({ initialOrder, isSandbox }: PaymentScreenProps) {
  const status = usePaymentStatus(initialOrder);
  const { order } = status;
  const hydrated = useCartHydrated();
  const closePendingPayment = useCartStore(
    (state) => state.closePendingPayment,
  );

  // O carrinho só esvazia aqui, quando o pagamento é confirmado. Cancelado, nada sai dele.
  useEffect(() => {
    if (!hydrated || order.status === "AWAITING_PAYMENT") return;
    closePendingPayment(
      order.code,
      order.status === "CANCELLED" ? [] : order.items,
    );
  }, [hydrated, order, closePendingPayment]);

  if (order.status === "CANCELLED") return <ClosedPayment order={order} />;
  if (order.status !== "AWAITING_PAYMENT") {
    return <PaymentConfirmed order={order} />;
  }
  return <AwaitingPayment {...status} isSandbox={isSandbox} />;
}

function Title() {
  return (
    <div className="mb-6 flex items-center gap-2">
      <Link
        href={cartLink}
        aria-label={copy.backToCart}
        className="-ml-2 grid size-10 place-items-center rounded-full transition-colors duration-150 hover:bg-muted"
      >
        <ArrowLeft aria-hidden="true" size={22} />
      </Link>
      <h1 className="heading-soft text-[1.5rem] md:text-[2rem]">
        {copy.title}
      </h1>
    </div>
  );
}

function Countdown({
  order,
  millisecondsLeft,
}: {
  order: PublicOrder;
  millisecondsLeft: number | null;
}) {
  return (
    <div className="rounded-[1.75rem] bg-muted/50 p-6">
      <p className="text-sm text-ink-soft">
        {formatOrderName(order.code)} · {copy.total}
      </p>
      <p className="text-xl font-bold tabular-nums">
        {formatPrice(order.totalInCents)}
      </p>
      <div className="mt-4 flex items-baseline justify-between gap-4">
        <span className="text-sm">{copy.timeLeft}</span>
        <span role="timer" className="text-3xl font-bold tabular-nums">
          {millisecondsLeft === null
            ? "–:––"
            : formatCountdown(millisecondsLeft)}
        </span>
      </div>
      <div
        aria-hidden="true"
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full origin-left rounded-full bg-accent transition-transform duration-1000 ease-linear"
          style={{
            transform: `scaleX(${remainingFraction(millisecondsLeft ?? Infinity)})`,
          }}
        />
      </div>
    </div>
  );
}

function AwaitingPayment({
  order,
  millisecondsLeft,
  stalled,
  refresh,
  checkAgain,
  isSandbox,
}: ReturnType<typeof usePaymentStatus> & { isSandbox: boolean }) {
  const [simulateState, setSimulateState] = useState<SimulateState>("idle");
  const timeIsUp = millisecondsLeft !== null && millisecondsLeft <= 0;
  const pending = order.payment?.status === "PENDING" ? order.payment : null;
  const pix = pending?.method === "PIX" ? pending.pix : null;
  const invoiceUrl =
    pending?.method === "CREDIT_CARD" ? pending.invoiceUrl : null;

  async function simulate() {
    setSimulateState("busy");
    const result = await apiRequest(
      "POST",
      `/orders/${order.code}/simulate-payment`,
    );
    if (!result.ok) return setSimulateState("error");
    setSimulateState("done");
    // O webhook leva um instante: confere logo, sem esperar o próximo ciclo.
    setTimeout(refresh, 2500);
  }

  return (
    <>
      <Title />
      <div className="flex flex-col gap-6">
        <Countdown order={order} millisecondsLeft={millisecondsLeft} />

        {timeIsUp ? (
          // Sem QR nem link depois do prazo: ninguém paga um pedido que está sendo cancelado.
          <div role="status" className="flex flex-col items-center py-8">
            {stalled ? (
              <>
                <p className="text-center">{copy.stalled}</p>
                <button
                  type="button"
                  onClick={checkAgain}
                  className="button button-outline-ink mt-4 cursor-pointer"
                >
                  {copy.checkAgain}
                </button>
              </>
            ) : (
              <>
                <CircleNotch
                  aria-hidden="true"
                  size={32}
                  className="animate-spin"
                />
                <p className="mt-3">{copy.checking}</p>
              </>
            )}
          </div>
        ) : (
          <>
            <section
              aria-labelledby="payment-method-title"
              className="flex flex-col gap-4"
            >
              <h2
                id="payment-method-title"
                className="text-[1.0625rem] font-semibold"
              >
                {invoiceUrl ? copy.card.title : copy.pix.title}
              </h2>
              {pix && (
                <PixPanel
                  pix={pix}
                  isSandbox={isSandbox}
                  onSimulate={simulate}
                  simulateState={simulateState}
                />
              )}
              {invoiceUrl && (
                <CardPanel invoiceUrl={invoiceUrl} isSandbox={isSandbox} />
              )}
              {!pix && !invoiceUrl && (
                <FormMessage tone="info">{copy.unavailable}</FormMessage>
              )}
            </section>
            <Link
              href={checkoutLink}
              className="mx-auto block w-fit px-3 py-1.5 text-sm font-semibold text-ink-soft transition-colors duration-150 hover:text-ink"
            >
              {copy.change}
            </Link>
          </>
        )}
      </div>
    </>
  );
}

function ClosedPayment({ order }: { order: PublicOrder }) {
  // Cancelado depois do prazo: o tempo acabou. Antes disso, foi substituído por um pedido novo.
  const timedOut = order.timeline.some(
    (entry) =>
      entry.status === "CANCELLED" &&
      Date.parse(entry.at) >= Date.parse(order.payBy),
  );
  const text = timedOut ? copy.expired : copy.closed;

  return (
    <>
      <Title />
      <div
        role="status"
        className="flex flex-col items-center py-8 text-center"
      >
        <StateIllustration name="linkExpired" />
        <h2 className="mt-4 heading-soft text-[1.25rem]">{text.title}</h2>
        <p className="mt-1 max-w-sm text-sm text-ink-soft">{text.text}</p>
        <Link href={cartLink} className="button button-accent mt-6">
          {copy.backToCart}
        </Link>
      </div>
    </>
  );
}
