"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cartLink, checkoutLink } from "@/lib/links";
import { useCartHydrated, useCartStore } from "@/stores/cart-store";

// Telas de compra sem rodapé: o checkout e o pagamento em qualquer tamanho e, no celular, o carrinho com itens
// (lá o botão de finalizar fica preso embaixo). Decidido pelo caminho, e não por CSS com :has: com
// Cache Components o Next mantém a página anterior escondida no documento, e o seletor a enxergaria.
export function FooterVisibility({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hydrated = useCartHydrated();
  const hasItems = useCartStore((state) => state.items.length > 0);

  // Vale para o checkout e para o pagamento (/finalizar/DC-000123).
  if (pathname === checkoutLink || pathname.startsWith(`${checkoutLink}/`))
    return null;
  const hideOnMobile = pathname === cartLink && hydrated && hasItems;

  return (
    <div className={hideOnMobile ? "max-lg:hidden" : undefined}>{children}</div>
  );
}
