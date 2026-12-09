import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CartSkeleton } from "@/components/cart/CartSkeleton";
import { PaymentScreen } from "@/components/checkout/PaymentScreen";
import { paymentCopy as copy } from "@/data/copy";
import { paymentLink, signInLinkReturningTo } from "@/lib/links";
import { OrderNotFoundError } from "@/server/errors/order.errors";
import { getSignedInUser } from "@/server/lib/current-user";
import { isPaymentSandbox } from "@/server/lib/payment/get-payment-gateway";
import { presentOrder } from "@/server/presenters/order.presenter";
import { orderService } from "@/server/services/order.service";

type PaymentPageProps = { params: Promise<{ code: string }> };

// Página pessoal: não serve para a busca.
export const metadata: Metadata = {
  title: copy.metaTitle,
  robots: { index: false, follow: false },
};

async function Payment({ params }: PaymentPageProps) {
  const code = (await params).code.toUpperCase();
  const user = await getSignedInUser();
  if (!user) redirect(signInLinkReturningTo(paymentLink(code)));

  const order = await orderService.getByCode(user.id, code).catch((error) => {
    // Pedido que não existe ou é de outra pessoa: mesma resposta, a página 404.
    if (error instanceof OrderNotFoundError) notFound();
    throw error;
  });

  return (
    <PaymentScreen
      // Outro pedido, outra tela: nada do anterior é reaproveitado.
      key={code}
      initialOrder={presentOrder(order)}
      isSandbox={isPaymentSandbox}
    />
  );
}

export default function PaymentPage({ params }: PaymentPageProps) {
  return (
    <div className="px-(--gutter) pt-24 pb-24 md:pt-28 lg:pb-[4.5rem]">
      <div className="mx-auto max-w-md">
        <Suspense fallback={<CartSkeleton />}>
          <Payment params={params} />
        </Suspense>
      </div>
    </div>
  );
}
