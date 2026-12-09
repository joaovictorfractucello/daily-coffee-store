import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountPageTitle } from "@/components/account/AccountPageTitle";
import {
  AccountShell,
  accountPageClass,
} from "@/components/account/AccountShell";
import { AccountSkeleton } from "@/components/account/AccountSkeleton";
import { AddressForm } from "@/components/account/AddressForm";
import { addressesCopy as copy } from "@/data/copy";
import {
  accountAddressesLink,
  newAddressLink,
  signInLinkReturningTo,
} from "@/lib/links";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { getSignedInUser } from "@/server/lib/current-user";

export const metadata: Metadata = {
  title: copy.newTitle,
  robots: { index: false, follow: false },
};

type SearchParams = Promise<{ next?: string }>;

async function NewAddress({ searchParams }: { searchParams: SearchParams }) {
  const user = await getSignedInUser();
  if (!user) redirect(signInLinkReturningTo(newAddressLink));
  // `?next=` leva de volta ao checkout depois de salvar; só caminhos internos (safeRedirectPath).
  const next = safeRedirectPath(
    (await searchParams).next,
    accountAddressesLink,
  );

  return (
    <AccountShell user={user} active="addresses">
      <div className="flex flex-col gap-6">
        <AccountPageTitle
          title={copy.newTitle}
          intro={copy.intro}
          backHref={accountAddressesLink}
          backLabel={copy.backToAddresses}
        />
        <AddressForm redirectTo={next} />
      </div>
    </AccountShell>
  );
}

export default function NewAddressPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className={accountPageClass}>
      <Suspense fallback={<AccountSkeleton />}>
        <NewAddress searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
