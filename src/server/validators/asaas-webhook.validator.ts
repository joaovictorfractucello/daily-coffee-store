import "server-only";
import { z } from "zod";

// Só os campos usados. O resto do corpo (inclusive o token do cartão, que permite cobrar de novo)
// é descartado aqui e nunca é guardado.
export const asaasWebhookSchema = z.object({
  id: z.string().min(1).max(100),
  event: z.string().min(1).max(100),
  payment: z.object({
    id: z.string().min(1).max(100),
    status: z.string().max(50).optional(),
    value: z.number().nonnegative(),
    billingType: z.string().max(30).optional(),
    externalReference: z.string().max(100).nullish(),
  }),
});

export type AsaasWebhookEvent = z.infer<typeof asaasWebhookSchema>;
