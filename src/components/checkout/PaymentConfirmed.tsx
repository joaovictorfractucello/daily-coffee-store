"use client";

import {
  LazyMotion,
  MotionConfig,
  type Transition,
  useReducedMotion,
} from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { paymentCopy as copy } from "@/data/copy";
import { menuLink, orderLink } from "@/lib/links";
import type { PublicOrder } from "@/server/presenters/order.presenter";
import { celebrate } from "./celebrate";

const loadFeatures = () =>
  import("@/lib/motion-features").then((mod) => mod.default);

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const RING_DELAYS = [0.3, 0.55];

// O selo, plano: o círculo verde aparece com mola, o "check" é desenhado e dois anéis se abrem.
// O check é um SVG próprio porque o ícone da biblioteca não permite animar o traço.
function Seal() {
  const reduceMotion = useReducedMotion();
  const timed = (transition: Transition): Transition =>
    reduceMotion ? { duration: 0 } : transition;

  return (
    <div aria-hidden="true" className="relative size-28">
      {RING_DELAYS.map((delay) => (
        <m.span
          key={delay}
          className="absolute inset-0 rounded-full border-2 border-success"
          initial={{ opacity: 0, scale: 1 }}
          animate={{ opacity: [0, 0.7, 0], scale: [1, 1.2, 1.8] }}
          transition={timed({ delay, duration: 1, ease: "easeOut" })}
        />
      ))}
      <m.span
        className="absolute inset-0 rounded-full bg-success"
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={timed({ type: "spring", duration: 0.7, bounce: 0.5 })}
      />
      <svg viewBox="0 0 112 112" className="relative size-full text-white">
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
            pathLength: { delay: 0.25, duration: 0.45, ease: EASE_OUT },
            opacity: { delay: 0.25, duration: 0.01 },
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

  const sealRef = useRef<HTMLDivElement>(null);
  useEffect(() => celebrate(sealRef.current), []);

  return (
    <LazyMotion features={loadFeatures} strict>
      {/* "Reduzir movimento": some o deslocamento e a escala; fica o aparecer. */}
      <MotionConfig reducedMotion="user">
        {/* A altura é a da tela menos o respiro de cima e de baixo da página: fica no meio. */}
        <div className="flex min-h-[calc(100svh-12rem)] flex-col items-center justify-center text-center md:min-h-[calc(100svh-13rem)] lg:min-h-[calc(100svh-11.5rem)]">
          <div ref={sealRef}>
            <Seal />
          </div>

          <div role="status">
            <Rise delay={0.35}>
              <h1 className="mt-7 heading-soft text-[1.75rem] md:text-[2.25rem]">
                {copy.confirmed.title}
              </h1>
            </Rise>
            <Rise delay={0.42}>
              <p className="mt-2 text-ink-soft">{copy.confirmed.text}</p>
            </Rise>
          </div>

          <Rise delay={0.5} className="mt-8 flex w-full flex-col gap-3">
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
