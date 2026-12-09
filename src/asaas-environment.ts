// Ambientes do Asaas aceitos e a trava que impede misturar chave e endereço (ADR 013).
// Fica fora do env.ts para ser testável: o env.ts lê o process.env assim que é importado.

export const ASAAS_SANDBOX_URL = "https://api-sandbox.asaas.com/v3";
export const ASAAS_PRODUCTION_URL = "https://api.asaas.com/v3";

export const ASAAS_API_URLS = [
  ASAAS_SANDBOX_URL,
  ASAAS_PRODUCTION_URL,
] as const;
export type AsaasApiUrl = (typeof ASAAS_API_URLS)[number];

// O Asaas identifica o ambiente pelo começo da chave.
const keyPrefixByUrl: Record<AsaasApiUrl, string> = {
  [ASAAS_SANDBOX_URL]: "$aact_hmlg_",
  [ASAAS_PRODUCTION_URL]: "$aact_prod_",
};

// Devolve o problema da chave, ou null quando ela combina com o endereço. Uma chave de produção com
// o endereço do sandbox (ou o contrário) faria a simulação de pagamento existir com dinheiro real.
export function asaasKeyIssue(url: AsaasApiUrl, key: string): string | null {
  const expectedPrefix = keyPrefixByUrl[url];
  if (key.startsWith(expectedPrefix)) return null;
  if (key.startsWith("aact_")) {
    // Sem o "$": no .env local, o Next troca "$nome" pelo valor de outra variável.
    return 'a chave perdeu o "$" do começo: no .env, escreva \\$aact_...';
  }
  return `a chave não é do ambiente de ${url}: ela deve começar com ${expectedPrefix}`;
}
