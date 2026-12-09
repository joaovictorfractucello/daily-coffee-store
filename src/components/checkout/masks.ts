import { onlyDigits } from "@/lib/checkout-schemas";

// Máscaras só de apresentação: o que vai para a API são os dígitos (o servidor revalida).
export function maskPhone(value: string) {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 2) return digits;
  const cut = digits.length > 10 ? 7 : 6;
  const head = digits.slice(2, cut);
  const tail = digits.slice(cut);
  return `(${digits.slice(0, 2)}) ${head}${tail ? `-${tail}` : ""}`;
}

export function maskCpf(value: string) {
  const digits = onlyDigits(value).slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}
