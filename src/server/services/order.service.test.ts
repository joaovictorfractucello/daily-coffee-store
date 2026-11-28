import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product, User } from "@/generated/prisma/client";
import { RateLimitedError } from "@/server/errors/auth.errors";
import {
  AddressNotFoundError,
  DeliveryUnavailableError,
} from "@/server/errors/delivery.errors";
import {
  CartItemsUnavailableError,
  EmptyOrderError,
  OrderNotAwaitingPaymentError,
  OrderNotFoundError,
} from "@/server/errors/order.errors";
import {
  CpfRequiredError,
  PaymentCustomerNotFoundError,
  PaymentNotSimulatableError,
  PaymentUnavailableError,
} from "@/server/errors/payment.errors";
import { getPaymentGateway } from "@/server/lib/payment/get-payment-gateway";
import type { PaymentGateway } from "@/server/lib/payment/payment-gateway";
import { orderRepository } from "@/server/repositories/order.repository";
import { userRepository } from "@/server/repositories/user.repository";
import { addressService } from "./address.service";
import { cartService } from "./cart.service";
import { orderService, type CheckoutInput } from "./order.service";
import { rateLimitService } from "./rate-limit.service";

vi.mock("@/env", () => ({ env: { APP_URL: "https://loja.example" } }));
vi.mock("@/server/lib/deployment", () => ({ isProductionDeployment: false }));
vi.mock("@/server/lib/payment/get-payment-gateway", () => ({
  getPaymentGateway: vi.fn(),
}));
vi.mock("@/server/repositories/order.repository", () => ({
  orderRepository: {
    reserveNumber: vi.fn(),
    create: vi.fn(),
    findOwnedByNumber: vi.fn(),
    findOwnedByCheckoutKey: vi.fn(),
    listByUser: vi.fn(),
    addPayment: vi.fn(),
    closePendingPayment: vi.fn(),
  },
}));
vi.mock("@/server/repositories/user.repository", () => ({
  userRepository: {
    saveAsaasCustomerIfEmpty: vi.fn(),
    clearAsaasCustomer: vi.fn(),
  },
}));
vi.mock("./address.service", () => ({ addressService: { get: vi.fn() } }));
vi.mock("./cart.service", () => ({ cartService: { quote: vi.fn() } }));
vi.mock("./rate-limit.service", () => ({
  rateLimitService: { consume: vi.fn() },
}));

const now = new Date("2026-11-27T12:00:00Z");
const CPF = "52998224725";

const gateway = {
  isSandbox: true,
  createCustomer: vi.fn(),
  createCharge: vi.fn(),
  deleteCharge: vi.fn(),
  confirmSandboxCharge: vi.fn(),
} satisfies PaymentGateway;

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    name: "Ana",
    email: "ana@example.test",
    passwordHash: null,
    emailVerifiedAt: now,
    role: "CUSTOMER",
    phone: null,
    asaasCustomerId: "cus_1",
    isDemo: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const latte: Product = {
  id: "prod-latte",
  name: "Latte",
  slug: "latte",
  description: "",
  priceInCents: 1400,
  imageUrl: "/latte.webp",
  category: "CAFES",
  isActive: true,
  isFeatured: false,
  createdAt: now,
  updatedAt: now,
};

const pickupInput: CheckoutInput = {
  items: [{ productId: latte.id, quantity: 2 }],
  fulfillmentType: "PICKUP",
  phone: "11987654321",
  paymentMethod: "PIX",
  checkoutKey: "6f1c1d5e-6b3c-4c1e-9c55-2f7a2a5d9b11",
};

const deliveryInput: CheckoutInput = {
  ...pickupInput,
  fulfillmentType: "DELIVERY",
  addressId: "addr-1",
};

const savedAddress = {
  id: "addr-1",
  userId: "user-1",
  cep: "09010000",
  street: "Rua Coronel Oliveira Lima",
  number: "100",
  complement: null,
  neighborhoodName: "Centro",
  city: "Santo André",
  state: "SP",
  deliveryCityId: "city-sa",
  label: "HOME" as const,
  customLabel: null,
  isDefault: true,
  createdAt: now,
  updatedAt: now,
  deliveryCity: {
    id: "city-sa",
    name: "Santo André",
    state: "SP",
    deliveryFeeInCents: 1000,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  },
};

const pixCharge = {
  id: "pay_1",
  invoiceUrl: "https://sandbox.asaas.com/i/abc",
  pix: {
    payload: "000201...",
    qrCodeImage: "iVBOR...",
    expiresAt: new Date("2026-11-28T02:59:59Z"),
  },
};

function orderInDb(overrides: Record<string, unknown> = {}) {
  return {
    id: "order-1",
    number: 42,
    userId: "user-1",
    status: "AWAITING_PAYMENT",
    totalInCents: 2800,
    payments: [
      {
        id: "payment-1",
        asaasPaymentId: "pay_1",
        method: "PIX",
        status: "PENDING",
      },
    ],
    ...overrides,
  } as never;
}

function quoteCart(products: Product[], unavailableProductIds: string[] = []) {
  const items = products.map((product) => ({
    product,
    quantity: 2,
    lineTotalInCents: product.priceInCents * 2,
  }));
  vi.mocked(cartService.quote).mockResolvedValue({
    items,
    unavailableProductIds,
    subtotalInCents: items.reduce(
      (total, item) => total + item.lineTotalInCents,
      0,
    ),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getPaymentGateway).mockReturnValue(gateway);
  vi.mocked(orderRepository.findOwnedByCheckoutKey).mockResolvedValue(null);
  vi.mocked(orderRepository.reserveNumber).mockResolvedValue(42);
  vi.mocked(orderRepository.create).mockImplementation(
    async (order) => ({ ...order, created: true }) as never,
  );
  gateway.createCharge.mockResolvedValue(pixCharge);
  gateway.deleteCharge.mockResolvedValue("deleted");
  quoteCart([latte]);
  vi.mocked(addressService.get).mockResolvedValue(savedAddress);
});

describe("orderService.create", () => {
  it("uses the database prices and charges the server-side total", async () => {
    await orderService.create(makeUser(), pickupInput);

    expect(gateway.createCharge).toHaveBeenCalledWith({
      customerId: "cus_1",
      method: "PIX",
      amountInCents: 2800,
      orderId: expect.any(String),
      description: "Pedido DC-000042 · Daily Coffee",
      successUrl: undefined,
    });
    const created = vi.mocked(orderRepository.create).mock.calls[0][0];
    expect(created).toMatchObject({
      number: 42,
      fulfillmentType: "PICKUP",
      subtotalInCents: 2800,
      deliveryFeeInCents: 0,
      totalInCents: 2800,
      delivery: null,
      customerPhone: "11987654321",
      items: [
        {
          productId: "prod-latte",
          productName: "Latte",
          unitPriceInCents: 1400,
          quantity: 2,
        },
      ],
      payment: {
        asaasPaymentId: "pay_1",
        method: "PIX",
        amountInCents: 2800,
        pixPayload: "000201...",
      },
    });
    // O id do pedido vai para o Asaas antes de gravar, e é o mesmo gravado.
    expect(gateway.createCharge.mock.calls[0][0].orderId).toBe(created.id);
  });

  it("adds the fee of the saved address city and copies the address", async () => {
    await orderService.create(makeUser(), deliveryInput);

    expect(addressService.get).toHaveBeenCalledWith("user-1", "addr-1");
    expect(vi.mocked(orderRepository.create).mock.calls[0][0]).toMatchObject({
      deliveryFeeInCents: 1000,
      totalInCents: 3800,
      delivery: {
        deliveryCep: "09010000",
        deliveryStreet: "Rua Coronel Oliveira Lima",
        deliveryCity: "Santo André",
        deliveryState: "SP",
      },
    });
  });

  it("refuses another person's address (404 from the address service)", async () => {
    vi.mocked(addressService.get).mockRejectedValue(new AddressNotFoundError());

    await expect(
      orderService.create(makeUser(), deliveryInput),
    ).rejects.toBeInstanceOf(AddressNotFoundError);
    expect(gateway.createCharge).not.toHaveBeenCalled();
  });

  it("refuses an address whose city stopped being served", async () => {
    vi.mocked(addressService.get).mockResolvedValue({
      ...savedAddress,
      deliveryCity: { ...savedAddress.deliveryCity, isActive: false },
    });

    await expect(
      orderService.create(makeUser(), deliveryInput),
    ).rejects.toBeInstanceOf(DeliveryUnavailableError);
  });

  it("reports unavailable items with their ids and charges nothing", async () => {
    quoteCart([latte], ["prod-gone"]);

    const error = await orderService
      .create(makeUser(), pickupInput)
      .catch((e) => e);

    expect(error).toBeInstanceOf(CartItemsUnavailableError);
    expect(error.details).toEqual({ unavailableProductIds: ["prod-gone"] });
    expect(gateway.createCharge).not.toHaveBeenCalled();
  });

  it("refuses an empty order", async () => {
    quoteCart([]);

    await expect(
      orderService.create(makeUser(), pickupInput),
    ).rejects.toBeInstanceOf(EmptyOrderError);
  });

  it("asks for the CPF only when there is no payment customer yet", async () => {
    await expect(
      orderService.create(makeUser({ asaasCustomerId: null }), pickupInput),
    ).rejects.toBeInstanceOf(CpfRequiredError);
    expect(gateway.createCustomer).not.toHaveBeenCalled();
  });

  it("creates the payment customer with the CPF on the first order", async () => {
    gateway.createCustomer.mockResolvedValue("cus_new");
    vi.mocked(userRepository.saveAsaasCustomerIfEmpty).mockResolvedValue(
      "cus_new",
    );

    await orderService.create(
      makeUser({ asaasCustomerId: null }),
      pickupInput,
      CPF,
    );

    expect(gateway.createCustomer).toHaveBeenCalledWith({
      name: "Ana",
      email: "ana@example.test",
      phone: "11987654321",
      cpf: CPF,
      userId: "user-1",
    });
    expect(gateway.createCharge.mock.calls[0][0].customerId).toBe("cus_new");
    // O CPF não vai para o banco.
    expect(
      JSON.stringify(vi.mocked(orderRepository.create).mock.calls),
    ).not.toContain(CPF);
  });

  it("uses the customer saved by a concurrent checkout", async () => {
    gateway.createCustomer.mockResolvedValue("cus_lost_race");
    vi.mocked(userRepository.saveAsaasCustomerIfEmpty).mockResolvedValue(
      "cus_winner",
    );

    await orderService.create(
      makeUser({ asaasCustomerId: null }),
      pickupInput,
      CPF,
    );

    expect(gateway.createCharge.mock.calls[0][0].customerId).toBe("cus_winner");
  });

  it("reuses the saved customer and ignores a CPF sent again", async () => {
    await orderService.create(makeUser(), pickupInput, CPF);

    expect(gateway.createCustomer).not.toHaveBeenCalled();
    expect(gateway.createCharge.mock.calls[0][0].customerId).toBe("cus_1");
  });

  it("clears a customer that vanished from Asaas and asks for the CPF again", async () => {
    gateway.createCharge.mockRejectedValue(new PaymentCustomerNotFoundError());

    await expect(
      orderService.create(makeUser(), pickupInput),
    ).rejects.toBeInstanceOf(CpfRequiredError);
    expect(userRepository.clearAsaasCustomer).toHaveBeenCalledWith(
      "user-1",
      "cus_1",
    );
  });

  it("saves nothing when Asaas fails", async () => {
    gateway.createCharge.mockRejectedValue(new PaymentUnavailableError());

    await expect(
      orderService.create(makeUser(), pickupInput),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
    expect(orderRepository.create).not.toHaveBeenCalled();
  });

  it("deletes the charge when saving the order fails", async () => {
    vi.mocked(orderRepository.create).mockRejectedValue(new Error("db down"));

    await expect(orderService.create(makeUser(), pickupInput)).rejects.toThrow(
      "db down",
    );
    expect(gateway.deleteCharge).toHaveBeenCalledWith("pay_1");
  });

  it("returns the existing order for a checkout key already used (double click)", async () => {
    const existing = orderInDb();
    vi.mocked(orderRepository.findOwnedByCheckoutKey).mockResolvedValue(
      existing,
    );

    await expect(orderService.create(makeUser(), pickupInput)).resolves.toBe(
      existing,
    );
    expect(gateway.createCharge).not.toHaveBeenCalled();
  });

  it("respects the per-person limit before charging", async () => {
    vi.mocked(rateLimitService.consume).mockRejectedValue(
      new RateLimitedError(60),
    );

    await expect(
      orderService.create(makeUser(), pickupInput),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(rateLimitService.consume).toHaveBeenCalledWith(
      "checkoutPerUser",
      "user-1",
    );
    expect(gateway.createCharge).not.toHaveBeenCalled();
  });
});

describe("orderService.retryPayment", () => {
  beforeEach(() => {
    vi.mocked(orderRepository.findOwnedByNumber).mockResolvedValue(orderInDb());
  });

  it("deletes the pending attempt before creating the new one", async () => {
    gateway.createCharge.mockResolvedValue({
      ...pixCharge,
      id: "pay_2",
      pix: null,
    });

    await orderService.retryPayment(makeUser(), "DC-000042", "CREDIT_CARD");

    expect(orderRepository.findOwnedByNumber).toHaveBeenCalledWith(
      "user-1",
      42,
    );
    expect(gateway.deleteCharge).toHaveBeenCalledWith("pay_1");
    expect(orderRepository.closePendingPayment).toHaveBeenCalledWith(
      "payment-1",
      "CANCELLED",
    );
    expect(gateway.createCharge).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "CREDIT_CARD",
        amountInCents: 2800,
        orderId: "order-1",
      }),
    );
    expect(orderRepository.addPayment).toHaveBeenCalledWith(
      "order-1",
      expect.objectContaining({
        asaasPaymentId: "pay_2",
        method: "CREDIT_CARD",
      }),
    );
  });

  it("stops when Asaas refuses to delete the pending attempt (already paid)", async () => {
    gateway.deleteCharge.mockResolvedValue("refused");

    await expect(
      orderService.retryPayment(makeUser(), "DC-000042", "CREDIT_CARD"),
    ).rejects.toBeInstanceOf(OrderNotAwaitingPaymentError);
    expect(orderRepository.closePendingPayment).not.toHaveBeenCalled();
    expect(gateway.createCharge).not.toHaveBeenCalled();
  });

  it("stops when Asaas is unavailable while deleting", async () => {
    gateway.deleteCharge.mockRejectedValue(new PaymentUnavailableError());

    await expect(
      orderService.retryPayment(makeUser(), "DC-000042", "PIX"),
    ).rejects.toBeInstanceOf(PaymentUnavailableError);
    expect(gateway.createCharge).not.toHaveBeenCalled();
  });

  it.each(["PAID", "CANCELLED"])(
    "refuses an order that is %s",
    async (status) => {
      vi.mocked(orderRepository.findOwnedByNumber).mockResolvedValue(
        orderInDb({ status }),
      );

      await expect(
        orderService.retryPayment(makeUser(), "DC-000042", "PIX"),
      ).rejects.toBeInstanceOf(OrderNotAwaitingPaymentError);
      expect(gateway.deleteCharge).not.toHaveBeenCalled();
    },
  );

  it("answers 404 for another person's order or an invalid code", async () => {
    vi.mocked(orderRepository.findOwnedByNumber).mockResolvedValue(null);

    await expect(
      orderService.retryPayment(makeUser(), "DC-000042", "PIX"),
    ).rejects.toBeInstanceOf(OrderNotFoundError);
    await expect(
      orderService.getByCode("user-1", "XYZ"),
    ).rejects.toBeInstanceOf(OrderNotFoundError);
  });
});

describe("orderService.simulatePixPayment", () => {
  beforeEach(() => {
    vi.mocked(orderRepository.findOwnedByNumber).mockResolvedValue(orderInDb());
  });

  it("asks the sandbox to confirm the pending Pix, without changing the status", async () => {
    await orderService.simulatePixPayment(makeUser(), "DC-000042");

    expect(gateway.confirmSandboxCharge).toHaveBeenCalledWith("pay_1");
    expect(orderRepository.closePendingPayment).not.toHaveBeenCalled();
  });

  it("is refused outside the sandbox", async () => {
    vi.mocked(getPaymentGateway).mockReturnValue({
      ...gateway,
      isSandbox: false,
    });

    await expect(
      orderService.simulatePixPayment(makeUser(), "DC-000042"),
    ).rejects.toBeInstanceOf(PaymentNotSimulatableError);
    expect(gateway.confirmSandboxCharge).not.toHaveBeenCalled();
  });

  it("is refused for a card attempt", async () => {
    vi.mocked(orderRepository.findOwnedByNumber).mockResolvedValue(
      orderInDb({
        payments: [
          {
            id: "payment-1",
            asaasPaymentId: "pay_1",
            method: "CREDIT_CARD",
            status: "PENDING",
          },
        ],
      }),
    );

    await expect(
      orderService.simulatePixPayment(makeUser(), "DC-000042"),
    ).rejects.toBeInstanceOf(PaymentNotSimulatableError);
  });
});
