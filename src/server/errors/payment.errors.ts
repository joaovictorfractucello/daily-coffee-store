import "server-only";
import { AppError } from "./app-error";

// Asaas fora do ar, lento, com resposta inesperada ou sem chave configurada: mensagem genérica.
export class PaymentUnavailableError extends AppError {
  constructor() {
    super({
      message: "Não foi possível iniciar o pagamento agora. Tente de novo.",
      code: "PAYMENT_UNAVAILABLE",
      kind: "UNAVAILABLE",
    });
  }
}

// Primeiro pedido (ou cliente que sumiu do Asaas): o CPF é necessário para criar o cliente.
export class CpfRequiredError extends AppError {
  constructor() {
    super({
      message: "Informe o CPF para o pagamento.",
      code: "CPF_REQUIRED",
      kind: "UNPROCESSABLE",
    });
  }
}

// O Asaas recusou os dados do cliente (na prática, o CPF). A mensagem não repete o CPF.
export class CustomerRejectedError extends AppError {
  constructor() {
    super({
      message: "Não foi possível validar o CPF. Confira e tente de novo.",
      code: "CUSTOMER_REJECTED",
      kind: "UNPROCESSABLE",
    });
  }
}

// O cliente salvo não existe mais no Asaas (ex.: sandbox reiniciado). Uso interno: o service limpa
// o id salvo e responde CpfRequiredError.
export class PaymentCustomerNotFoundError extends AppError {
  constructor() {
    super({
      message: "Cliente de pagamento não encontrado.",
      code: "PAYMENT_CUSTOMER_NOT_FOUND",
      kind: "UNPROCESSABLE",
    });
  }
}

// O pedido anterior não pôde ser cancelado porque a cobrança já foi paga: criar outra faria a
// pessoa pagar duas vezes.
export class PaymentInProgressError extends AppError {
  constructor() {
    super({
      message:
        "Seu pagamento anterior está sendo confirmado. Aguarde um instante.",
      code: "PAYMENT_IN_PROGRESS",
      kind: "CONFLICT",
    });
  }
}

// Simular pagamento só existe com o Asaas sandbox e para um Pix pendente.
export class PaymentNotSimulatableError extends AppError {
  constructor() {
    super({
      message: "Este pagamento não pode ser simulado.",
      code: "PAYMENT_NOT_SIMULATABLE",
      kind: "CONFLICT",
    });
  }
}
