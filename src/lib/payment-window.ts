// Prazo para pagar um pedido, como nos apps de delivery. O servidor cancela o pedido vencido e a
// tela mostra o cronômetro: os dois usam esta mesma conta.
export const PAYMENT_WINDOW_MINUTES = 5;

const PAYMENT_WINDOW_MS = PAYMENT_WINDOW_MINUTES * 60_000;

export const paymentDeadline = (createdAt: Date) =>
  new Date(createdAt.getTime() + PAYMENT_WINDOW_MS);

export const isPaymentWindowOver = (createdAt: Date, now = new Date()) =>
  now >= paymentDeadline(createdAt);

// 299_000 vira "4:59". Arredonda para cima, para "0:00" só aparecer quando acabou mesmo.
export function formatCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Parte do prazo que ainda resta, de 1 (acabou de abrir) a 0 (venceu).
export const remainingFraction = (millisecondsLeft: number) =>
  Math.min(1, Math.max(0, millisecondsLeft / PAYMENT_WINDOW_MS));
