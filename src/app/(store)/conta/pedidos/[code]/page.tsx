import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountPageTitle } from "@/components/account/AccountPageTitle";
import {
  AccountShell,
  accountPageClass,
} from "@/components/account/AccountShell";
import { AccountSkeleton } from "@/components/account/AccountSkeleton";
import { OrderDetail } from "@/components/orders/OrderDetail";
import { ordersCopy as copy } from "@/data/copy";
import {
  orderLink,
  accountOrdersLink,
  signInLinkReturningTo,
} from "@/lib/links";
import { formatOrderName } from "@/lib/checkout-schemas";
import { OrderNotFoundError } from "@/server/errors/order.errors";
import { getSignedInUser } from "@/server/lib/current-user";
import { presentOrder } from "@/server/presenters/order.presenter";
import { orderService } from "@/server/services/order.service";

type OrderPageProps = { params: Promise<{ code: string }> };

export const metadata: Metadata = {
  title: copy.metaTitle,
  robots: { index: false, follow: false },
};

async function Order({ params }: OrderPageProps) {
  const code = (await params).code.toUpperCase();
  const user = await getSignedInUser();
  if (!user) redirect(signInLinkReturningTo(orderLink(code)));

  const order = await orderService.getByCode(user.id, code).catch((error) => {
    // Pedido que não existe ou é de outra pessoa: mesma resposta, a página 404.
    if (error instanceof OrderNotFoundError) notFound();
    throw error;
  });

  return (
    <AccountShell user={user} active="orders">
      <div className="flex flex-col gap-6">
        <AccountPageTitle
          title={formatOrderName(code)}
          backHref={accountOrdersLink}
          backLabel={copy.backToOrders}
        />
        <OrderDetail order={presentOrder(order)} />
      </div>
    </AccountShell>
  );
}

export default function OrderPage({ params }: OrderPageProps) {
  return (
    <div className={accountPageClass}>
      <Suspense fallback={<AccountSkeleton />}>
        <Order params={params} />
      </Suspense>
    </div>
  );
}
