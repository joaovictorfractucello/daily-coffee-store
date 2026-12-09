"use client";

import { useEffect, useState } from "react";
import { fetchCartQuote } from "@/components/cart/fetch-cart-quote";
import type { PublicProduct } from "@/server/presenters/product.presenter";
import { useCartHydrated, useCartStore } from "@/stores/cart-store";

export type CheckoutLine = { product: PublicProduct; quantity: number };

type CartLoad =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; lines: CheckoutLine[] };

// Lê o carrinho do navegador e pede os preços ao servidor. Produto que saiu do ar é tirado do
// carrinho. Os valores são só para mostrar: o pedido recalcula tudo no servidor.
export function useCheckoutCart() {
  const hydrated = useCartHydrated();
  const items = useCartStore((state) => state.items);
  const removeItems = useCartStore((state) => state.removeItems);
  const [load, setLoad] = useState<{ key: string; result: CartLoad }>();
  const [attempt, setAttempt] = useState(0);
  // Fica ligado depois de tirar os itens: o carrinho muda e a consulta recomeça, mas o aviso continua.
  const [removedUnavailable, setRemovedUnavailable] = useState(false);

  const key = `${attempt}:${items.map((item) => `${item.productId}x${item.quantity}`).join(",")}`;

  useEffect(() => {
    if (!hydrated || items.length === 0) return;

    const controller = new AbortController();
    fetchCartQuote(useCartStore.getState().items, controller.signal)
      .then((quote) => {
        const byId = new Map(
          quote.items.map(({ product }) => [product.id, product]),
        );
        const current = useCartStore.getState().items;
        const lines = current.flatMap((item) => {
          const product = byId.get(item.productId);
          return product ? [{ product, quantity: item.quantity }] : [];
        });
        setLoad({ key, result: { status: "ready", lines } });
        if (quote.unavailableProductIds.length > 0) {
          setRemovedUnavailable(true);
          removeItems(quote.unavailableProductIds);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setLoad({ key, result: { status: "error" } });
      });
    return () => controller.abort();
    // `items` entra só pela chave: quantidade nova pede preços de novo, igual ao carrinho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, key, removeItems]);

  const result: CartLoad =
    load?.key === key ? load.result : { status: "loading" };

  return {
    hydrated,
    isEmpty: hydrated && items.length === 0,
    cart: result,
    removedUnavailable,
    items,
    reload: () => setAttempt((count) => count + 1),
  };
}
