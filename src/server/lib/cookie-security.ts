import "server-only";

// O `next dev` é aberto pelo celular em http://<ip da rede>, e fora de HTTPS e do localhost o
// navegador descarta cookie `secure` (o login "funciona", mas a sessão não fica). Só o
// desenvolvimento relaxa: qualquer outro valor de NODE_ENV mantém o cookie protegido.
export const SECURE_COOKIES = process.env.NODE_ENV !== "development";

// O prefixo __Host- obriga o navegador a só aceitar o cookie com `secure`, `path=/` e sem domínio:
// um subdomínio comprometido não consegue sobrescrevê-lo. Sem `secure`, o prefixo não pode ir.
export const cookieName = (name: string) =>
  SECURE_COOKIES ? `__Host-${name}` : name;
