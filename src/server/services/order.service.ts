import "server-only";
import { randomUUID } from "node:crypto";
import type { User } from "@/generated/prisma/client";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { env } from "@/env";
import type { CartItem } from "@/lib/cart";
import {
  formatOrderCode,
  formatOrderName,
  parseOrderCode,
  type FulfillmentTypeValue,
} from "@/lib/checkout-schemas";
import { paymentLink } from "@/lib/links";
import { isPaymentWindowOver } from "@/lib/payment-window";
import { DeliveryUnavailableError } from "@/server/errors/delivery.errors";
import {
  CartItemsUnavailableError,
  EmptyOrderError,
  OrderNotAwaitingPaymentError,
  OrderNotFoundError,
} from "@/server/errors/order.errors";
import {
  CpfRequiredError,
  PaymentCustomerNotFoundError,
  PaymentInProgressError,
  PaymentNotSimulatableError,
  PaymentUnavailableError,
} from "@/server/errors/payment.errors";
import { isProductionDeployment } from "@/server/lib/deployment";
import { logPaymentEvent } from "@/server/lib/payment-log";
import { getPaymentGateway } from "@/server/lib/payment/get-payment-gateway";
import type { CreatedCharge } from "@/server/lib/payment/payment-gateway";
import { isUniqueViolation } from "@/server/lib/prisma-errors";
import {
  orderRepository,
  type DeliverySnapshot,
  type NewPaymentAttempt,
} from "@/server/repositories/order.repository";
import { paymentRepository } from "@/server/repositories/payment.repository";
import { userRepository } from "@/server/repositories/user.repository";
import { addressService } from "./address.service";
import { cartService } from "./cart.service";
import { rateLimitService } from "./rate-limit.service";

export type CheckoutInput = {
  items: CartItem[];
  fulfillmentType: FulfillmentTypeValue;
  addressId?: string;
  phone: string;
  paymentMethod: PaymentMethod;
  checkoutKey: string;
};

// Pedidos mostrados em "Meus pedidos". Paginação só se alguém passar disso.
const ORDER_LIST_LIMIT = 50;

type DeliveryChoice = { feeInCents: number; snapshot: DeliverySnapshot | null };

// Taxa e endereço copiados para o pedido. O endereço precisa ser do próprio usuário (404 se não
// for) e a cidade precisa continuar atendida.
async function resolveDelivery(
  userId: string,
  input: CheckoutInput,
): Promise<DeliveryChoice> {
  if (input.fulfillmentType === "PICKUP")
    return { feeInCents: 0, snapshot: null };

  const address = await addressService.get(userId, input.addressId ?? "");
  if (!address.deliveryCity.isActive) throw new DeliveryUnavailableError();
  return {
    feeInCents: address.deliveryCity.deliveryFeeInCents,
    snapshot: {
      deliveryCep: address.cep,
      deliveryStreet: address.street,
      deliveryNumber: address.number,
      deliveryComplement: address.complement,
      deliveryNeighborhood: address.neighborhoodName,
      deliveryCity: address.city,
      deliveryState: address.state,
    },
  };
}

// Cliente do Asaas: criado no primeiro checkout com o CPF (que só vai para o Asaas) e reaproveitado
// depois. Com o cliente já salvo, o CPF enviado é ignorado.
async function ensurePaymentCustomer(
  user: User,
  phone: string,
  cpf: string | undefined,
): Promise<string> {
  if (user.asaasCustomerId) return user.asaasCustomerId;
  if (!cpf) throw new CpfRequiredError();

  const createdId = await getPaymentGateway().createCustomer({
    name: user.name,
    email: user.email,
    phone,
    cpf,
    userId: user.id,
  });
  // Quem perder a corrida (dois checkouts ao mesmo tempo) usa o id que ficou salvo.
  return (
    (await userRepository.saveAsaasCustomerIfEmpty(user.id, createdId)) ??
    createdId
  );
}

function returnUrl(code: string): string | undefined {
  // Só o domínio da produção está registrado na conta do Asaas (ADR 013).
  return isProductionDeployment
    ? `${env.APP_URL}${paymentLink(code)}`
    : undefined;
}

function toPaymentAttempt(
  charge: CreatedCharge,
  method: PaymentMethod,
  amountInCents: number,
): NewPaymentAttempt {
  return {
    asaasPaymentId: charge.id,
    method,
    amountInCents,
    invoiceUrl: charge.invoiceUrl,
    pixPayload: charge.pix?.payload ?? null,
    pixQrCodeImage: charge.pix?.qrCodeImage ?? null,
    pixExpiresAt: charge.pix?.expiresAt ?? null,
  };
}

// Cria a cobrança e trata o cliente que sumiu do Asaas (sandbox reiniciado): limpa o id salvo e
// pede o CPF de novo.
async function createCharge(
  user: Pick<User, "id">,
  customerId: string,
  charge: {
    orderId: string;
    code: string;
    method: PaymentMethod;
    amountInCents: number;
  },
): Promise<CreatedCharge> {
  try {
    return await getPaymentGateway().createCharge({
      customerId,
      method: charge.method,
      amountInCents: charge.amountInCents,
      orderId: charge.orderId,
      description: `${formatOrderName(charge.code)} · Daily Coffee`,
      successUrl: returnUrl(charge.code),
    });
  } catch (error) {
    if (error instanceof PaymentCustomerNotFoundError) {
      await userRepository.clearAsaasCustomer(user.id, customerId);
      throw new CpfRequiredError();
    }
    throw error;
  }
}

// Melhor esforço: a cobrança que não virou pedido não pode ficar pagável no Asaas.
async function discardCharge(chargeId: string) {
  await getPaymentGateway()
    .deleteCharge(chargeId)
    .catch(() => undefined);
}

async function findOwnedOrder(userId: string, code: string) {
  const orderNumber = parseOrderCode(code);
  const order =
    orderNumber === null
      ? null
      : await orderRepository.findOwnedByNumber(userId, orderNumber);
  if (!order) throw new OrderNotFoundError();
  return order;
}

type UnpaidOrder = NonNullable<
  Awaited<ReturnType<typeof orderRepository.listAwaitingByUser>>[number]
>;

// Apaga a cobrança no Asaas e só então cancela o pedido, para nunca sobrar um Pix pagável de um
// pedido cancelado. "refused": houve pagamento (ou o Asaas não deixa apagar) e o pedido fica como
// está até o webhook.
async function cancelUnpaidOrder(
  order: Pick<UnpaidOrder, "id" | "payments">,
  reason: "payment_window" | "replaced",
): Promise<"cancelled" | "refused" | "unchanged"> {
  // Dinheiro que entrou sem o pedido virar pago (ex.: valor diferente) fica para conferência.
  if (order.payments.some((payment) => payment.status === "CONFIRMED"))
    return "refused";

  const pending = order.payments.find(
    (payment) => payment.status === "PENDING",
  );
  if (pending) {
    const result = await getPaymentGateway().deleteCharge(
      pending.asaasPaymentId,
    );
    if (result === "refused") return "refused";
  }

  const cancelled = await paymentRepository.cancelAwaitingOrder(
    order.id,
    reason === "payment_window" ? "EXPIRED" : "CANCELLED",
  );
  if (!cancelled) return "unchanged";
  logPaymentEvent("order_cancelled", { orderId: order.id, reason });
  return "cancelled";
}

// Não há agendador: o pedido vencido é cancelado quando alguém olha para ele. Se o Asaas não
// responder, a consulta segue com o pedido como está. Devolve true se vale a pena ler de novo.
async function expireIfOverdue(
  order: Pick<UnpaidOrder, "id" | "payments" | "status" | "createdAt">,
): Promise<boolean> {
  if (order.status !== "AWAITING_PAYMENT") return false;
  if (!isPaymentWindowOver(order.createdAt)) return false;
  try {
    return (await cancelUnpaidOrder(order, "payment_window")) !== "refused";
  } catch (error) {
    if (!(error instanceof PaymentUnavailableError)) throw error;
    logPaymentEvent("order_expiry_failed", { orderId: order.id });
    return false;
  }
}

// Um pedido aguardando por pessoa: o anterior é cancelado antes de existir outra cobrança. Falha
// fechada: se o Asaas não confirmar o cancelamento, o pedido novo não é criado.
async function replaceAwaitingOrders(userId: string) {
  for (const order of await orderRepository.listAwaitingByUser(userId)) {
    if ((await cancelUnpaidOrder(order, "replaced")) === "refused")
      throw new PaymentInProgressError();
  }
}

export const orderService = {
  // O servidor recalcula tudo: preços do banco, taxa da cidade do endereço salvo e total. A
  // cobrança é criada antes de gravar: se o Asaas falhar, nenhum pedido novo é gravado.
  async create(user: User, input: CheckoutInput, cpf?: string) {
    await rateLimitService.consume("checkoutPerUser", user.id);

    const existing = await orderRepository.findOwnedByCheckoutKey(
      user.id,
      input.checkoutKey,
    );
    if (existing) return existing;

    const quote = await cartService.quote(input.items);
    if (quote.unavailableProductIds.length > 0) {
      throw new CartItemsUnavailableError(quote.unavailableProductIds);
    }
    if (quote.items.length === 0) throw new EmptyOrderError();

    const delivery = await resolveDelivery(user.id, input);
    const totalInCents = quote.subtotalInCents + delivery.feeInCents;
    const customerId = await ensurePaymentCustomer(user, input.phone, cpf);
    await replaceAwaitingOrders(user.id);

    const orderId = randomUUID();
    const orderNumber = await orderRepository.reserveNumber();
    const code = formatOrderCode(orderNumber);
    const charge = await createCharge(user, customerId, {
      orderId,
      code,
      method: input.paymentMethod,
      amountInCents: totalInCents,
    });

    try {
      return await orderRepository.create({
        id: orderId,
        number: orderNumber,
        userId: user.id,
        fulfillmentType: input.fulfillmentType,
        subtotalInCents: quote.subtotalInCents,
        deliveryFeeInCents: delivery.feeInCents,
        totalInCents,
        customerPhone: input.phone,
        delivery: delivery.snapshot,
        checkoutKey: input.checkoutKey,
        items: quote.items.map(({ product, quantity }) => ({
          productId: product.id,
          productName: product.name,
          unitPriceInCents: product.priceInCents,
          quantity,
        })),
        payment: toPaymentAttempt(charge, input.paymentMethod, totalInCents),
      });
    } catch (error) {
      await discardCharge(charge.id);
      // O mesmo checkout enviado duas vezes ao mesmo tempo: devolve o pedido que ficou.
      if (isUniqueViolation(error)) {
        const created = await orderRepository.findOwnedByCheckoutKey(
          user.id,
          input.checkoutKey,
        );
        if (created) return created;
      }
      throw error;
    }
  },

  async list(userId: string) {
    const awaiting = await orderRepository.listAwaitingByUser(userId);
    for (const order of awaiting) await expireIfOverdue(order);
    return orderRepository.listByUser(userId, ORDER_LIST_LIMIT);
  },

  async getByCode(userId: string, code: string) {
    const order = await findOwnedOrder(userId, code);
    return (await expireIfOverdue(order))
      ? findOwnedOrder(userId, code)
      : order;
  },

  // Só no sandbox: pede ao Asaas para confirmar o Pix pendente. Não muda o status: quem marca o
  // pedido como pago continua sendo o webhook.
  async simulatePixPayment(user: User, code: string) {
    const gateway = getPaymentGateway();
    if (!gateway.isSandbox) throw new PaymentNotSimulatableError();
    await rateLimitService.consume("paymentSimulationPerUser", user.id);

    const order = await orderService.getByCode(user.id, code);
    if (order.status !== "AWAITING_PAYMENT")
      throw new OrderNotAwaitingPaymentError();
    const pending = order.payments.find(
      (payment) => payment.status === "PENDING",
    );
    if (!pending || pending.method !== "PIX")
      throw new PaymentNotSimulatableError();

    await gateway.confirmSandboxCharge(pending.asaasPaymentId);
  },
};
