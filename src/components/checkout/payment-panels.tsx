"use client";

import {
  ArrowSquareOut,
  Check,
  Copy,
  CreditCard,
} from "@phosphor-icons/react/ssr";
import { useEffect, useState } from "react";
import { paymentCopy as copy } from "@/data/copy";
import type { PublicOrder } from "@/server/presenters/order.presenter";

const COPIED_FEEDBACK_MS = 2000;

export type SimulateState = "idle" | "busy" | "done" | "error";

function SandboxNotice() {
  return (
    <p className="rounded-[8px] bg-muted px-3 py-2 text-xs text-ink-soft">
      <span className="font-bold text-ink">{copy.sandbox.badge}.</span>{" "}
      {copy.sandbox.text}
    </p>
  );
}

export function PixPanel({
  pix,
  isSandbox,
  onSimulate,
  simulateState,
}: {
  pix: NonNullable<NonNullable<PublicOrder["payment"]>["pix"]>;
  isSandbox: boolean;
  onSimulate: () => void;
  simulateState: SimulateState;
}) {
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");

  useEffect(() => {
    if (copied === "idle") return;
    const timer = setTimeout(() => setCopied("idle"), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(pix.payload);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="mx-auto w-fit rounded-[1rem] bg-white p-3">
        {/* QR em base64 vindo do Asaas: next/image não otimiza data URL. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:image/png;base64,${pix.qrCodeImage}`}
          alt={copy.pix.qrAlt}
          width={208}
          height={208}
          className="size-52"
        />
      </div>

      <div>
        <label htmlFor="pix-code" className="text-sm font-bold">
          {copy.pix.code}
        </label>
        <input
          id="pix-code"
          readOnly
          value={pix.payload}
          onFocus={(event) => event.target.select()}
          className="auth-input mt-1.5 h-11 w-full truncate rounded-[8px] border border-line px-3 text-sm text-ink-soft"
        />
      </div>

      <button
        type="button"
        onClick={copyCode}
        className="button button-accent w-full cursor-pointer"
      >
        {copied === "ok" ? (
          <Check aria-hidden="true" size={18} weight="bold" />
        ) : (
          <Copy aria-hidden="true" size={18} />
        )}
        {copied === "ok" ? copy.pix.copied : copy.pix.copy}
      </button>
      <p aria-live="polite" className="-mt-3 min-h-4 text-sm text-danger-ink">
        {copied === "failed" && copy.pix.copyFailed}
      </p>

      <ol className="flex flex-col gap-2 text-sm text-ink-soft">
        {copy.pix.steps.map((step, index) => (
          <li key={step} className="flex gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-light"
            >
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <p className="flex items-center justify-center gap-2 text-sm text-ink-soft">
        <span
          aria-hidden="true"
          className="size-2 animate-pulse rounded-full bg-accent"
        />
        {copy.pix.waiting}
      </p>

      {isSandbox && (
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <SandboxNotice />
          <button
            type="button"
            onClick={onSimulate}
            disabled={simulateState === "busy" || simulateState === "done"}
            className="button button-outline-ink w-full cursor-pointer disabled:cursor-wait disabled:opacity-60"
          >
            {simulateState === "busy"
              ? copy.sandbox.simulating
              : copy.sandbox.simulate}
          </button>
          <p aria-live="polite" className="text-sm text-ink-soft">
            {simulateState === "done" && copy.sandbox.simulated}
            {simulateState === "error" && (
              <span className="text-danger-ink">
                {copy.sandbox.simulateError}
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

export function CardPanel({
  invoiceUrl,
  isSandbox,
}: {
  invoiceUrl: string;
  isSandbox: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">{copy.card.text}</p>
      <a
        href={invoiceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="button button-accent w-full"
      >
        <CreditCard aria-hidden="true" size={18} />
        {copy.card.pay}
        <ArrowSquareOut aria-hidden="true" size={16} />
      </a>
      {isSandbox && (
        <div className="flex flex-col gap-2">
          <SandboxNotice />
          <details className="text-sm text-ink-soft">
            <summary className="cursor-pointer font-semibold text-ink">
              {copy.sandbox.testCardTitle}
            </summary>
            <ul className="mt-2 flex flex-col gap-1 tabular-nums">
              <li>{copy.sandbox.testCardApproved}</li>
              <li>{copy.sandbox.testCardDeclined}</li>
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}
