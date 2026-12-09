import { orderController } from "@/server/controllers/order.controller";
import { withErrorHandler } from "@/server/errors/error-handler";
import { withAuth } from "@/server/middlewares/with-auth";

export const POST = withErrorHandler(withAuth(orderController.simulatePayment));
