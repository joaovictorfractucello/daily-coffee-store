import Image from "next/image";
import Link from "next/link";
import { authCopy } from "@/data/copy";
import { menuLink } from "@/lib/links";

const copy = authCopy.account;

// Banner claro, como os outros cards, com foto. Com pedidos, a conta mostra o último no lugar dele.
export function NoOrdersBanner() {
  return (
    <section className="relative overflow-hidden rounded-[1.5rem] bg-surface px-5 py-6 md:px-8 md:py-8">
      <div className="relative z-10 max-w-[60%]">
        <h2 className="heading-soft text-[1.125rem] md:text-[1.75rem]">
          {copy.noOrdersTitle}
        </h2>
        <p className="mt-1 text-sm text-ink-soft md:text-base">
          {copy.noOrdersText}
        </p>
        <Link
          href={menuLink}
          className="button button-accent mt-4 min-h-10 px-4 py-2 text-sm md:min-h-12 md:px-6 md:text-base"
        >
          {copy.seeMenu}
        </Link>
      </div>
      <div className="absolute -right-6 -bottom-8 size-40 overflow-hidden rounded-full md:-right-4 md:-bottom-10 md:size-52">
        <Image
          src="/images/produtos/espresso.webp"
          alt=""
          fill
          sizes="(min-width: 768px) 208px, 160px"
          className="object-cover"
        />
      </div>
    </section>
  );
}
