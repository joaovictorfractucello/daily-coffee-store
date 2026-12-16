import { ArrowLeft } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CartSkeleton } from "@/components/cart/CartSkeleton";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { checkoutCopy as copy } from "@/data/copy";
import { cartLink, checkoutLink, signInLinkReturningTo } from "@/lib/links";
import { getSignedInUser } from "@/server/lib/current-user";
import { presentAddress } from "@/server/presenters/address.presenter";
import { addressService } from "@/server/services/address.service";

// Página pessoal: não serve para a busca.
export const metadata: Metadata = {
  title: copy.metaTitle,
  robots: { index: false, follow: false },
};

// Lê o cookie da requisição: só este trecho é gerado na hora; o título é pré-renderizado.
async function Checkout() {
  const user = await getSignedInUser();
  if (!user) redirect(signInLinkReturningTo(checkoutLink));
  const addresses = await addressService.list(user.id);

  return (
    <CheckoutView
      addresses={addresses.map(presentAddress)}
      name={user.name}
      email={user.email}
      phone={user.phone}
      needsCpf={!user.asaasCustomerId}
    />
  );
}

export default function CheckoutPage() {
  return (
    <div className="px-(--gutter) pt-24 pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:pt-28 lg:pb-[4.5rem]">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center gap-2">
          <Link
            href={cartLink}
            aria-label={copy.backToCart}
            className="-ml-2 grid size-10 place-items-center rounded-full transition-colors duration-150 hover:bg-muted"
          >
            <ArrowLeft aria-hidden="true" size={22} />
          </Link>
          <h1 className="heading-soft text-[1.5rem] md:text-[2rem]">
            {copy.title}
          </h1>
        </div>
        <Suspense fallback={<CartSkeleton />}>
          <Checkout />
        </Suspense>
      </div>
    </div>
  );
}
