import { paymentWebhookController } from "@/server/controllers/payment-webhook.controller";
import { withErrorHandler } from "@/server/errors/error-handler";

// Chamado pelo Asaas (sem sessão): autenticado pelo token no cabeçalho, dentro do controller.
export const POST = withErrorHandler(paymentWebhookController.receive);
