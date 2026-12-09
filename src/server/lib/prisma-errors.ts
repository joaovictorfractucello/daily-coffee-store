import "server-only";
import { Prisma } from "@/generated/prisma/client";

// Violação de índice único (ex.: o mesmo checkout enviado duas vezes ao mesmo tempo).
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}
