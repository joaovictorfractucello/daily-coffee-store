import "server-only";
import { cookies } from "next/headers";
import { cookieName, SECURE_COOKIES } from "./cookie-security";

// `secure` e `__Host-` (ver cookie-security). `httpOnly`: o JavaScript da página não
// lê o token (um XSS não rouba a sessão). `sameSite=lax`: não vai junto em POST vindo de outro site.
export const SESSION_COOKIE = cookieName("session");

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function writeSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: SECURE_COOKIES,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete({
    name: SESSION_COOKIE,
    path: "/",
    secure: SECURE_COOKIES,
    httpOnly: true,
    sameSite: "lax",
  });
}
