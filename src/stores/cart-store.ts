"use client";

import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  addCartItem,
  removeCartItems,
  sanitizeCartItems,
  sanitizePendingPayment,
  setCartItemQuantity,
  settlePendingPayment,
  type CartItem,
  type CartSnapshot,
  type PendingPaymentMarker,
} from "@/lib/cart";

const CART_STORAGE_KEY = "daily-coffee-cart";

type CartState = CartSnapshot & {
  addItem: (item: CartItem) => void;
  setQuantity: (productId: string, quantity: number) => void;
  removeItems: (productIds: string[]) => void;
  setPendingPayment: (marker: PendingPaymentMarker) => void;
  // Sem itens pagos (pedido cancelado), só esquece o pagamento.
  closePendingPayment: (code: string, paidItems?: CartItem[]) => void;
};

// Carrinho no navegador (ADR 010): só ids, quantidades e o pedido aguardando pagamento. As regras ficam em
// src/lib/cart.ts; aqui só o estado. A leitura do localStorage espera o componente montar
// (skipHydration), para o HTML do servidor e o primeiro desenho no navegador serem iguais.
export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      pendingPayment: null,
      addItem: (item) =>
        set(({ items }) => ({ items: addCartItem(items, item) })),
      setQuantity: (productId, quantity) =>
        set(({ items }) => ({
          items: setCartItemQuantity(items, productId, quantity),
        })),
      removeItems: (productIds) =>
        set(({ items }) => ({ items: removeCartItems(items, productIds) })),
      setPendingPayment: (pendingPayment) => set({ pendingPayment }),
      closePendingPayment: (code, paidItems = []) =>
        set((cart) => settlePendingPayment(cart, code, paidItems)),
    }),
    {
      name: CART_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ items, pendingPayment }) => ({ items, pendingPayment }),
      merge: (persisted, current) => {
        const stored = persisted as Partial<
          Record<keyof CartSnapshot, unknown>
        >;
        return {
          ...current,
          items: sanitizeCartItems(stored?.items),
          pendingPayment: sanitizePendingPayment(stored?.pendingPayment),
        };
      },
      skipHydration: true,
    },
  ),
);

const subscribeToHydration = (onChange: () => void) =>
  useCartStore.persist.onFinishHydration(onChange);
const hasHydrated = () => useCartStore.persist.hasHydrated();
const notHydratedOnServer = () => false;

// Lê o localStorage na primeira montagem e diz se já leu. Quem mostra o carrinho (contador, página)
// espera o `true` para não desenhar um carrinho vazio que logo muda. Também relê quando outra aba
// muda o carrinho, para uma aba não sobrescrever a outra.
export function useCartHydrated() {
  useEffect(() => {
    if (!useCartStore.persist.hasHydrated()) useCartStore.persist.rehydrate();

    const rehydrateFromOtherTab = (event: StorageEvent) => {
      if (event.key === CART_STORAGE_KEY) useCartStore.persist.rehydrate();
    };
    window.addEventListener("storage", rehydrateFromOtherTab);
    return () => window.removeEventListener("storage", rehydrateFromOtherTab);
  }, []);

  return useSyncExternalStore(
    subscribeToHydration,
    hasHydrated,
    notHydratedOnServer,
  );
}
