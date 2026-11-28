import "server-only";
import {
  presentOrder,
  presentOrderSummary,
} from "@/server/presenters/order.presenter";
import { orderService } from "@/server/services/order.service";
import type { ValidSession } from "@/server/services/session.service";
import {
  createOrderSchema,
  orderCodeSchema,
  retryPaymentSchema,
} from "@/server/validators/order.validator";
import { parseInput } from "@/server/validators/parse-input";
import { readJsonBody } from "./read-json-body";

type OrderRouteContext = { params: Promise<{ code: string }> };

const readCode = async ({ params }: OrderRouteContext) =>
  parseInput(orderCodeSchema, (await params).code).toUpperCase();

const noStore = { "Cache-Control": "private, no-store" };

export const orderController = {
  async create(
    request: Request,
    _context: unknown,
    { user }: ValidSession,
  ): Promise<Response> {
    // O CPF sai da entrada aqui e vai só para o gateway: nunca chega a uma chamada do banco (cujo
    // erro imprime os argumentos no log).
    const { cpf, ...input } = parseInput(
      createOrderSchema,
      await readJsonBody(request),
    );
    const order = await orderService.create(user, input, cpf);
    return Response.json(
      { order: presentOrder(order) },
      { status: 201, headers: noStore },
    );
  },

  async list(
    _request: Request,
    _context: unknown,
    { user }: ValidSession,
  ): Promise<Response> {
    const orders = await orderService.list(user.id);
    return Response.json(
      { orders: orders.map(presentOrderSummary) },
      { headers: noStore },
    );
  },

  async get(
    _request: Request,
    context: OrderRouteContext,
    { user }: ValidSession,
  ): Promise<Response> {
    const order = await orderService.getByCode(
      user.id,
      await readCode(context),
    );
    return Response.json({ order: presentOrder(order) }, { headers: noStore });
  },

  async retryPayment(
    request: Request,
    context: OrderRouteContext,
    { user }: ValidSession,
  ): Promise<Response> {
    const code = await readCode(context);
    const { paymentMethod } = parseInput(
      retryPaymentSchema,
      await readJsonBody(request),
    );
    const order = await orderService.retryPayment(user, code, paymentMethod);
    return Response.json(
      { order: presentOrder(order) },
      { status: 201, headers: noStore },
    );
  },

  async simulatePayment(
    _request: Request,
    context: OrderRouteContext,
    { user }: ValidSession,
  ): Promise<Response> {
    await orderService.simulatePixPayment(user, await readCode(context));
    return new Response(null, { status: 202 });
  },
};
