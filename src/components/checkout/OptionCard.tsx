import type { ReactNode } from "react";

type OptionCardProps = {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
};

// Opção de escolha única em forma de card (entrega/retirada, endereço, pagamento). O rádio nativo
// fica escondido mas continua sendo o controle: teclado e leitor de tela funcionam como em qualquer rádio.
export function OptionCard({
  name,
  value,
  checked,
  onChange,
  children,
}: OptionCardProps) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-[1.5rem] border p-4 transition-[border-color,background-color] duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${checked ? "border-ink bg-muted/50" : "border-transparent bg-muted/50 hover:bg-muted/80"}`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-150 ${checked ? "border-ink" : "border-ink-soft/60"}`}
      >
        {checked && <span className="size-2.5 rounded-full bg-ink" />}
      </span>
      <span className="flex min-w-0 flex-1 items-start gap-3">{children}</span>
    </label>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-[1.125rem] font-bold">{children}</h2>;
}
