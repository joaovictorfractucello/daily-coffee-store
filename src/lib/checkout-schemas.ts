import { z } from "zod";

// Regras do checkout usadas pela tela (aviso rápido) e pelo servidor (a que vale).

// Mesmas listas dos enums do Prisma (a tela não importa o cliente do banco).
export const FULFILLMENT_TYPES = ["DELIVERY", "PICKUP"] as const;
export type FulfillmentTypeValue = (typeof FULFILLMENT_TYPES)[number];

export const PAYMENT_METHODS = ["PIX", "CREDIT_CARD"] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

// Dígitos verificadores do CPF (módulo 11). Sequências repetidas (111.111.111-11) passam na conta,
// mas não são CPFs válidos.
export function isValidCpf(value: string): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  const checkDigit = (length: number) => {
    const sum = [...cpf.slice(0, length)].reduce(
      (total, digit, index) => total + Number(digit) * (length + 1 - index),
      0,
    );
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };

  return checkDigit(9) === Number(cpf[9]) && checkDigit(10) === Number(cpf[10]);
}

// Aceita "529.982.247-25" ou "52998224725" e devolve só os dígitos. Nunca é salvo nem registrado.
export const cpfField = z
  .string()
  .trim()
  .max(14)
  .refine(isValidCpf)
  .transform(onlyDigits);

// Celular ou fixo com DDD: 10 ou 11 dígitos, aceitando máscara. Devolve só os dígitos.
export const phoneField = z
  .string()
  .trim()
  .max(20)
  .transform(onlyDigits)
  .pipe(z.string().regex(/^[1-9]{2}9?\d{8}$/));

// (11) 98765-4321 / (11) 3456-7890
export function formatPhone(phone: string): string {
  const digits = onlyDigits(phone);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

// Código legível do pedido a partir do número sequencial: 123 → "DC-000123".
export function formatOrderCode(orderNumber: number): string {
  return `DC-${String(orderNumber).padStart(6, "0")}`;
}

// Nome do pedido na tela e na fatura: "DC-000123" → "Pedido #123". O código completo fica na URL e na API.
export function formatOrderName(code: string): string {
  return `Pedido #${parseOrderCode(code) ?? code}`;
}

// "DC-000123" (ou "dc-123") → 123. Devolve null para qualquer outra coisa.
export function parseOrderCode(code: string): number | null {
  const match = /^DC-(\d{1,9})$/i.exec(code.trim());
  if (!match) return null;
  const orderNumber = Number(match[1]);
  return orderNumber > 0 ? orderNumber : null;
}
