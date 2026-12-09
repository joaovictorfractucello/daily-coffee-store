import "server-only";
import { AppError } from "./app-error";

// Produto desativado ou apagado entre o carrinho e o pagamento: a tela tira os itens com aviso.
export class CartItemsUnavailableError extends AppError {
  constructor(unavailableProductIds: string[]) {
    super({
      message: "Alguns itens não estão mais disponíveis.",
      code: "CART_ITEMS_UNAVAILABLE",
      kind: "CONFLICT",
      details: { unavailableProductIds },
    });
  }
}

export class EmptyOrderError extends AppError {
  constructor() {
    super({
      message: "O carrinho está vazio.",
      code: "EMPTY_ORDER",
      kind: "VALIDATION",
    });
  }
}

export class OrderNotFoundError extends AppError {
  constructor() {
    super({
      message: "Pedido não encontrado.",
      code: "ORDER_NOT_FOUND",
      kind: "NOT_FOUND",
    });
  }
}

// Trocar a forma de pagamento ou simular só vale para pedido aguardando pagamento.
export class OrderNotAwaitingPaymentError extends AppError {
  constructor() {
    super({
      message: "Este pedido não está aguardando pagamento.",
      code: "ORDER_NOT_AWAITING_PAYMENT",
      kind: "CONFLICT",
    });
  }
}
