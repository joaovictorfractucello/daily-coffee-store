import "server-only";
import { z } from "zod";
import {
  cpfField,
  FULFILLMENT_TYPES,
  PAYMENT_METHODS,
  phoneField,
} from "@/lib/checkout-schemas";
import { cartQuoteSchema } from "./cart.validator";

// Só os campos permitidos. Preço, taxa, total ou status enviados pela tela são descartados pelo Zod.
export const createOrderSchema = z
  .object({
    items: cartQuoteSchema.shape.items.min(1),
    fulfillmentType: z.enum(FULFILLMENT_TYPES),
    addressId: z.cuid().max(40).optional(),
    phone: phoneField,
    paymentMethod: z.enum(PAYMENT_METHODS),
    // Gerada pela tela a cada checkout (crypto.randomUUID).
    checkoutKey: z.uuid(),
    // Só no primeiro pedido. O controller tira o CPF daqui e entrega só ao gateway.
    cpf: cpfField.optional(),
  })
  .refine(
    (input) => input.fulfillmentType === "PICKUP" || Boolean(input.addressId),
    { path: ["addressId"] },
  );

export const retryPaymentSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS),
});

// Formato do código (DC-000123); o service confere se o pedido existe e é da pessoa.
export const orderCodeSchema = z
  .string()
  .trim()
  .regex(/^DC-\d{1,9}$/i);
