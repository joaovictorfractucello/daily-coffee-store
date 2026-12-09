"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { PublicOrder } from "@/server/presenters/order.presenter";

const POLL_INTERVAL_MS = 4000;
// A primeira consulta depois do prazo faz o servidor cancelar. Se o pedido continuar aguardando
// (pagamento em cima da hora esperando o webhook, ou Asaas fora do ar), consulta menos e depois
// para: não fica chamando o Asaas nem mantendo o banco acordado.
const SLOW_AFTER_OVERDUE_MS = 30_000;
const SLOW_POLL_INTERVAL_MS = 30_000;
const STOP_AFTER_OVERDUE_MS = 10 * 60_000;

// Acompanha um pedido aguardando pagamento: consulta o status (só com a aba visível) e conta o
// tempo que resta.
export function usePaymentStatus(initialOrder: PublicOrder) {
  const [order, setOrder] = useState(initialOrder);
  // null até montar: o relógio do servidor e o do navegador não precisam bater no primeiro desenho.
  const [now, setNow] = useState<number | null>(null);
  const [stalled, setStalled] = useState(false);
  const [round, setRound] = useState(0);

  const { code } = initialOrder;
  const awaiting = order.status === "AWAITING_PAYMENT";
  const deadline = Date.parse(order.payBy);

  const refresh = useCallback(async () => {
    const result = await apiRequest<{ order: PublicOrder }>(
      "GET",
      `/orders/${code}`,
    );
    if (result.ok) setOrder(result.data.order);
  }, [code]);

  useEffect(() => {
    if (!awaiting) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [awaiting]);

  useEffect(() => {
    if (!awaiting) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    const poll = async () => {
      if (document.visibilityState === "visible") await refresh();
      if (stopped) return;
      clearTimeout(timer);
      const overdue = Date.now() - deadline;
      if (overdue > STOP_AFTER_OVERDUE_MS) return setStalled(true);
      const interval =
        overdue > SLOW_AFTER_OVERDUE_MS
          ? SLOW_POLL_INTERVAL_MS
          : POLL_INTERVAL_MS;
      timer = setTimeout(
        poll,
        // Não passa do prazo sem consultar.
        overdue < 0 ? Math.min(interval, -overdue + 500) : interval,
      );
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };

    // Consulta logo ao aparecer: a tela pode ter ficado guardada pelo Next.
    timer = setTimeout(poll, 0);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [awaiting, deadline, refresh, round]);

  function checkAgain() {
    setStalled(false);
    setRound((current) => current + 1);
  }

  return {
    order,
    millisecondsLeft: now === null ? null : deadline - now,
    stalled,
    refresh,
    checkAgain,
  };
}
