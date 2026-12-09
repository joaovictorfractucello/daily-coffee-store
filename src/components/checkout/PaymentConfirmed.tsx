"use client";

import { MapPin, Storefront } from "@phosphor-icons/react/ssr";
import {
  LazyMotion,
  MotionConfig,
  type Transition,
  useReducedMotion,
} from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { paymentCopy as copy } from "@/data/copy";
import { formatOrderName } from "@/lib/checkout-schemas";
import { formatPrice } from "@/lib/format";
import { menuLink, orderLink } from "@/lib/links";
import type { PublicOrder } from "@/server/presenters/order.presenter";

const loadFeatures = () =>
  import("@/lib/motion-features").then((mod) => mod.default);

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

// Grãos que saltam do selo, um a cada 45 graus.
const BURST = Array.from({ length: 8 }, (_, index) => {
  const angle = (index * Math.PI) / 4;
  return { x: Math.cos(angle) * 84, y: Math.sin(angle) * 84 };
});

// O selo: o círculo aparece com mola, o "check" é desenhado e um anel se abre. O check é um SVG
// próprio porque o ícone da biblioteca não permite animar o traço.
function Seal() {
  const reduceMotion = useReducedMotion();
  const timed = (transition: Transition): Transition =>
    reduceMotion ? { duration: 0 } : transition;

  return (
    <div aria-hidden="true" className="relative size-28">
      <m.span
        className="absolute inset-0 rounded-full border-2 border-accent"
        initial={{ opacity: 0, scale: 1 }}
        animate={{ opacity: [0, 0.4, 0], scale: [1, 1.2, 1.75] }}
        transition={timed({ delay: 0.3, duration: 0.9, ease: "easeOut" })}
      />
      {BURST.map((grain) => (
        <m.span
          key={`${grain.x}-${grain.y}`}
          className="absolute top-1/2 left-1/2 -mt-1 -ml-1 size-2 rounded-full bg-accent"
          initial={{ opacity: 0, x: 0, y: 0 }}
          animate={{ opacity: [0, 1, 0], x: grain.x, y: grain.y }}
          transition={timed({ delay: 0.35, duration: 0.7, ease: EASE_OUT })}
        />
      ))}
      <m.span
        className="absolute inset-0 rounded-full bg-accent"
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={timed({ type: "spring", duration: 0.6, bounce: 0.4 })}
      />
      <svg viewBox="0 0 112 112" className="relative size-full text-light">
        <m.path
          d="M35 58 L49 72 L78 42"
          fill="none"
          stroke="currentColor"
          strokeWidth={9}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={timed({
            pathLength: { delay: 0.22, duration: 0.4, ease: EASE_OUT },
            opacity: { delay: 0.22, duration: 0.01 },
          })}
        />
      </svg>
    </div>
  );
}

function Rise({
  delay,
  className,
  children,
}: {
  delay: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}

export function PaymentConfirmed({ order }: { order: PublicOrder }) {
  // A pessoa pode estar no fim da tela do Pix quando o pagamento entra.
  // Com chaves: em navegadores novos o scrollTo devolve uma Promise, que o React trataria como
  // função de limpeza.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  const address = order.deliveryAddress;
  const ReceiveIcon = address ? MapPin : Storefront;

  return (
    <LazyMotion features={loadFeatures} strict>
      {/* "Reduzir movimento": some o deslocamento e a escala; fica o aparecer. */}
      <MotionConfig reducedMotion="user">
        <div className="flex flex-col items-center pt-6 text-center">
          <Seal />

          <div role="status">
            <Rise delay={0.35}>
              <h1 className="mt-7 heading-soft text-[1.75rem] md:text-[2.25rem]">
                {copy.confirmed.title}
              </h1>
            </Rise>
            <Rise delay={0.42}>
              <p className="mt-2 text-ink-soft">
                <span className="font-bold text-ink">
                  {formatOrderName(order.code)}
                </span>
                . {copy.confirmed.text}
              </p>
            </Rise>
          </div>

          <Rise delay={0.5} className="mt-7 w-full">
            <div className="rounded-[1.75rem] bg-muted/50 p-6 text-left">
              <ul className="flex flex-col gap-2 text-[0.9375rem]">
                {order.items.map((item) => (
                  <li
                    key={item.productId}
                    className="flex items-baseline justify-between gap-4"
                  >
                    <span className="min-w-0">
                      <span className="tabular-nums">{item.quantity}x</span>{" "}
                      {item.name}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatPrice(item.lineTotalInCents)}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="mt-4 flex items-baseline justify-between gap-4 border-t border-line pt-4">
                <dt>{copy.confirmed.total}</dt>
                <dd className="text-xl font-bold tabular-nums">
                  {formatPrice(order.totalInCents)}
                </dd>
              </dl>
              <p className="mt-4 flex gap-2.5 border-t border-line pt-4 text-sm text-ink-soft">
                <ReceiveIcon
                  aria-hidden="true"
                  size={18}
                  className="mt-0.5 shrink-0"
                />
                {address
                  ? `${copy.confirmed.deliveryTo} ${address.street}, ${address.number} · ${address.neighborhood}`
                  : copy.confirmed.pickup}
              </p>
            </div>
          </Rise>

          <Rise delay={0.58} className="mt-6 flex w-full flex-col gap-3">
            <Link
              href={orderLink(order.code)}
              className="button button-accent w-full"
            >
              {copy.confirmed.track}
            </Link>
            <Link href={menuLink} className="button button-outline-ink w-full">
              {copy.confirmed.menu}
            </Link>
          </Rise>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
