import "server-only";

export type ErrorKind =
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "UNPROCESSABLE"
  | "RATE_LIMITED"
  | "UNAVAILABLE";

// Dados extras que a tela precisa para reagir (ex.: ids dos itens indisponíveis). Vão na resposta:
// nunca coloque aqui dado pessoal ou detalhe interno.
export type AppErrorDetails = Record<string, unknown>;

type AppErrorParams = {
  message: string;
  code: string;
  kind: ErrorKind;
  details?: AppErrorDetails;
};

export class AppError extends Error {
  readonly code: string;
  readonly kind: ErrorKind;
  readonly details?: AppErrorDetails;

  constructor({ message, code, kind, details }: AppErrorParams) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.kind = kind;
    this.details = details;
  }
}
