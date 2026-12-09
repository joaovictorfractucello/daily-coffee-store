import "server-only";
import type { PaymentMethod } from "@/generated/prisma/enums";

export type NewCustomer = {
  name: string;
  email: string;
  phone: string;
  // Vai só para o provedor de pagamento: nunca é salvo nem registrado (ADR 005).
  cpf: string;
  // Nosso id do usuário, para achar o cliente no painel do provedor.
  userId: string;
};

export type NewCharge = {
  customerId: string;
  method: PaymentMethod;
  amountInCents: number;
  // Nosso id do pedido: volta no webhook e liga a cobrança ao pedido.
  orderId: string;
  description: string;
  // Para onde o provedor devolve a pessoa depois de pagar com cartão (só se o domínio for o
  // registrado na conta do provedor).
  successUrl?: string;
};

export type PixDetails = {
  payload: string;
  qrCodeImage: string;
  expiresAt: Date;
};

export type CreatedCharge = {
  id: string;
  invoiceUrl: string;
  pix: PixDetails | null;
};

// O resto do sistema só conhece esta interface (SPEC §4, "Serviços externos"): o Asaas é uma
// implementação. Erros: PaymentUnavailableError (fora do ar), CustomerRejectedError (dados do
// cliente recusados) e PaymentCustomerNotFoundError (cliente sumiu do provedor).
export interface PaymentGateway {
  // true no ambiente de testes do provedor: libera a simulação de pagamento.
  readonly isSandbox: boolean;
  createCustomer(customer: NewCustomer): Promise<string>;
  createCharge(charge: NewCharge): Promise<CreatedCharge>;
  // "deleted" também quando a cobrança já não existia; "refused" quando o provedor não deixa
  // apagar (na prática, porque já foi paga).
  deleteCharge(chargeId: string): Promise<"deleted" | "refused">;
  // Só no sandbox: pede ao provedor para confirmar a cobrança, como se a pessoa tivesse pago.
  confirmSandboxCharge(chargeId: string): Promise<void>;
}
