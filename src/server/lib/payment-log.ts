import "server-only";

export type PaymentLogEvent =
  | "order_paid"
  | "order_cancelled"
  // O prazo venceu, mas o Asaas não respondeu: o pedido é cancelado na próxima consulta.
  | "order_expiry_failed"
  // Evento recebido e deixado de lado (fora de ordem, valor diferente, tipo não tratado...).
  | "webhook_ignored"
  // Segunda cobrança paga para um pedido já pago: precisa de estorno manual.
  | "duplicate_payment"
  // Pagamento que chegou com o pedido já cancelado: precisa de estorno manual.
  | "payment_on_cancelled_order";

type PaymentLogDetails = {
  orderId?: string;
  paymentId?: string;
  eventType?: string;
  reason?: string;
};

// Linha do tempo dos pagamentos, para achar um pedido travado ou um estorno pendente. Só ids
// internos e códigos: nunca CPF, nome, telefone ou o corpo do evento.
export function logPaymentEvent(
  event: PaymentLogEvent,
  details: PaymentLogDetails = {},
) {
  const log =
    event === "order_paid" || event === "order_cancelled"
      ? console.info
      : console.warn;
  log(
    JSON.stringify({
      type: "payment",
      event,
      at: new Date().toISOString(),
      ...details,
    }),
  );
}
