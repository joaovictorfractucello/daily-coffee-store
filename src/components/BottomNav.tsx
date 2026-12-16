"use client";

import { BookOpen, House, Receipt, User } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { HomeLink } from "@/components/HomeLink";
import { usePathname } from "next/navigation";
import { bottomNavCopy } from "@/data/copy";
import {
  accountLink,
  accountOrdersLink,
  menuLink,
  signInLink,
  signUpLink,
} from "@/lib/links";

const itemClass =
  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold transition-[color,scale] duration-200 active:scale-95";

// O ícone preenchido da aba atual entra com um leve crescimento.
const activeIconClass =
  "motion-safe:animate-[nav-fill_220ms_var(--ease-snappy)]";

// Mesma barra, sem links, enquanto o BottomNav espera o caminho da página (usePathname precisa de Suspense).
export function BottomNavFallback() {
  return (
    <div
      aria-hidden="true"
      className="bottom-nav fixed inset-x-0 bottom-0 z-40 h-14 border-t border-line bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    />
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const onMenu = pathname.startsWith(menuLink);
  const onHome = pathname === "/";
  const onOrders = pathname.startsWith(accountOrdersLink);
  // "Pedidos" tem aba própria: dentro dela, "Perfil" não fica marcado.
  const onAccount =
    !onOrders &&
    [accountLink, signInLink, signUpLink].some((link) =>
      pathname.startsWith(link),
    );

  return (
    <nav
      aria-label={bottomNavCopy.label}
      className="bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="grid grid-cols-4">
        <li className="contents">
          <HomeLink
            aria-current={onHome ? "page" : undefined}
            className={`${itemClass} ${onHome ? "text-accent" : "text-ink-soft"}`}
          >
            <House
              aria-hidden="true"
              size={24}
              weight={onHome ? "fill" : "regular"}
              className={onHome ? activeIconClass : undefined}
            />
            {bottomNavCopy.home}
          </HomeLink>
        </li>
        <li className="contents">
          <Link
            href={menuLink}
            aria-current={onMenu ? "page" : undefined}
            className={`${itemClass} ${onMenu ? "text-accent" : "text-ink-soft"}`}
          >
            <BookOpen
              aria-hidden="true"
              size={24}
              weight={onMenu ? "fill" : "regular"}
              className={onMenu ? activeIconClass : undefined}
            />
            {bottomNavCopy.menu}
          </Link>
        </li>
        <li className="contents">
          {/* Sem sessão, a lista leva ao login e volta para cá depois. */}
          <Link
            href={accountOrdersLink}
            aria-current={onOrders ? "page" : undefined}
            className={`${itemClass} ${onOrders ? "text-accent" : "text-ink-soft"}`}
          >
            <Receipt
              aria-hidden="true"
              size={24}
              weight={onOrders ? "fill" : "regular"}
              className={onOrders ? activeIconClass : undefined}
            />
            {bottomNavCopy.orders}
          </Link>
        </li>
        <li className="contents">
          {/* Sem sessão, a /conta leva ao login e volta para cá depois. */}
          <Link
            href={accountLink}
            aria-current={onAccount ? "page" : undefined}
            className={`${itemClass} ${onAccount ? "text-accent" : "text-ink-soft"}`}
          >
            <User
              aria-hidden="true"
              size={24}
              weight={onAccount ? "fill" : "regular"}
              className={onAccount ? activeIconClass : undefined}
            />
            {bottomNavCopy.profile}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
