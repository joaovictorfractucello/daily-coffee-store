import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountPageTitle } from "@/components/account/AccountPageTitle";
import {
  AccountShell,
  accountPageClass,
} from "@/components/account/AccountShell";
import { AccountSkeleton } from "@/components/account/AccountSkeleton";
import { OrderList } from "@/components/orders/OrderList";
import { authCopy, ordersCopy as copy } from "@/data/copy";
import {
  accountLink,
  accountOrdersLink,
  signInLinkReturningTo,
} from "@/lib/links";
import { getSignedInUser } from "@/server/lib/current-user";
import { presentOrderSummary } from "@/server/presenters/order.presenter";
import { orderService } from "@/server/services/order.service";

export const metadata: Metadata = {
  title: copy.metaTitle,
  robots: { index: false, follow: false },
};

async function Orders() {
  const user = await getSignedInUser();
  if (!user) redirect(signInLinkReturningTo(accountOrdersLink));
  const orders = await orderService.list(user.id);

  return (
    <AccountShell user={user} active="orders">
      <div className="flex flex-col gap-6">
        <AccountPageTitle
          title={copy.title}
          intro={copy.intro}
          backHref={accountLink}
          backLabel={authCopy.account.backToAccount}
        />
        <OrderList orders={orders.map(presentOrderSummary)} />
      </div>
    </AccountShell>
  );
}

export default function OrdersPage() {
  return (
    <div className={accountPageClass}>
      <Suspense fallback={<AccountSkeleton />}>
        <Orders />
      </Suspense>
    </div>
  );
}
