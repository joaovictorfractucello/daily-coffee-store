import { z } from "zod";
import {
  ASAAS_API_URLS,
  ASAAS_SANDBOX_URL,
  asaasKeyIssue,
} from "./asaas-environment";

function hasCredentialsAndDatabaseName(connectionUrl: string) {
  const { username, password, pathname } = new URL(connectionUrl);
  return Boolean(username && password && pathname.length > 1);
}

const postgresConnectionUrl = z
  .url({ protocol: /^postgres(ql)?$/, hostname: z.regexes.domain })
  .refine(
    hasCredentialsAndDatabaseName,
    "precisa ter usuário, senha e nome do banco",
  );

const optionalText = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

const envSchema = z
  .object({
    NEXT_PUBLIC_MAP_EMBED_URL: z.string().optional(),
    DATABASE_URL: postgresConnectionUrl,
    DIRECT_URL: postgresConnectionUrl,
    VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
    // Endereço do site usado nos links dos e-mails, sem barra no fim.
    APP_URL: z
      .url({ protocol: /^https?$/ })
      .transform((url) => url.replace(/\/+$/, ""))
      .default("http://localhost:3000"),
    GMAIL_USER: optionalText,
    GMAIL_APP_PASSWORD: optionalText,
    // Cliente OAuth do Google Cloud. O redirect cadastrado lá é `${APP_URL}/api/auth/google/callback`.
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    // Pagamento (ADR 013). Só os endereços exatos do Asaas; o padrão é o sandbox.
    ASAAS_API_URL: z.enum(ASAAS_API_URLS).default(ASAAS_SANDBOX_URL),
    ASAAS_API_KEY: optionalText,
    // Token que o Asaas manda no cabeçalho do webhook. Um diferente em cada ambiente.
    ASAAS_WEBHOOK_TOKEN: z
      .string()
      .trim()
      .transform((value) => value || undefined)
      .pipe(z.string().min(32).max(255).optional())
      .optional(),
  })
  .superRefine((values, context) => {
    if (values.ASAAS_API_KEY) {
      const issue = asaasKeyIssue(values.ASAAS_API_URL, values.ASAAS_API_KEY);
      if (issue) {
        context.addIssue({
          code: "custom",
          path: ["ASAAS_API_KEY"],
          message: issue,
        });
      }
    }
  })
  // Na Vercel (staging e produção) os e-mails precisam sair de verdade, o Google e o pagamento
  // precisam funcionar: sem as credenciais, o build falha em vez de publicar um cadastro que nunca
  // envia o link de confirmação, um botão do Google quebrado ou um checkout que não cobra.
  .superRefine((values, context) => {
    if (!values.VERCEL_ENV) return;
    for (const key of [
      "APP_URL",
      "GMAIL_USER",
      "GMAIL_APP_PASSWORD",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "ASAAS_API_KEY",
      "ASAAS_WEBHOOK_TOKEN",
    ] as const) {
      if (!process.env[key]?.trim()) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: "obrigatória na Vercel",
        });
      }
    }
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  throw new Error(
    `Variáveis de ambiente inválidas (confira o .env e o .env.example):\n${z.prettifyError(parsedEnv.error)}`,
  );
}

export const env = parsedEnv.data;
