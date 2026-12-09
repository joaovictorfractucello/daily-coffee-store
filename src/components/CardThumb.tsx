import Image from "next/image";
import type { ReactNode } from "react";

type CardThumbProps = {
  src: string;
  // Desenhado por cima da foto (um ícone). A foto é decorativa: o texto ao lado diz tudo.
  children?: ReactNode;
};

// Miniatura quadrada dos cards de endereço (lista da conta e checkout). Foto genérica, igual em todos.
export function CardThumb({ src, children }: CardThumbProps) {
  return (
    <span
      aria-hidden="true"
      className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted sm:size-20"
    >
      <Image src={src} alt="" fill sizes="80px" className="object-cover" />
      {children}
    </span>
  );
}
