import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { prisma } from "@/lib/prisma";
import {
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_MAX_AGE,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_MAX_AGE,
  REFRESH_COOKIE_PATH,
} from "@/lib/auth";
import { SESSION_MARKER_COOKIE_NAME, SESSION_MARKER_MAX_AGE } from "@/lib/constants/auth";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const REFRESH_WINDOW_MS = 15 * 60 * 1000;
const REFRESH_MAX_PER_IP = 40;

/**
 * POST /api/auth/refresh
 * Cambia el token de renovación (cookie httpOnly) por un acceso nuevo, sin pedir la contraseña. Si el token ya no
 * sirve (cerró sesión en otro lado, pasaron 30 días o se desactivó la cuenta) responde 401 y limpia las cookies.
 */
export async function POST(req: NextRequest) {
  const isHttps = req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
  const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;

  const reject = () => {
    const response = NextResponse.json({ success: false, error: "Sesión expirada." }, { status: 401 });
    for (const [name, path] of [
      [AUTH_COOKIE_NAME, "/"],
      [REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH],
      [SESSION_MARKER_COOKIE_NAME, "/"],
    ] as const) {
      response.cookies.set({ name, value: "", httpOnly: true, secure: isHttps, sameSite: "lax", maxAge: 0, path });
    }
    return response;
  };

  if (!refreshToken) return reject();

  const rl = consumeRateLimit(`refresh:ip:${getClientIp(req.headers)}`, REFRESH_MAX_PER_IP, REFRESH_WINDOW_MS);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Demasiadas solicitudes de renovación de sesión." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session || !data.user) return reject();

  // Seguridad: si un administrador desactivó al usuario, no se le renueva la sesión aunque tenga refresh token.
  const dbUser = await prisma.user.findFirst({
    where: {
      OR: [
        { supabaseAuthId: data.user.id },
        ...(data.user.email ? [{ email: data.user.email.toLowerCase() }] : []),
      ],
    },
    select: { isActive: true },
  });
  if (!dbUser || !dbUser.isActive) return reject();

  const response = NextResponse.json({ success: true });
  const tokenLifetime =
    typeof data.session.expires_in === "number" && data.session.expires_in > 0 ? data.session.expires_in : 3600;

  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: data.session.access_token,
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax",
    maxAge: Math.min(AUTH_COOKIE_MAX_AGE, tokenLifetime),
    path: "/",
  });
  // Supabase rota el token de renovación en cada uso: hay que guardar el nuevo.
  response.cookies.set({
    name: REFRESH_COOKIE_NAME,
    value: data.session.refresh_token,
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax",
    maxAge: REFRESH_COOKIE_MAX_AGE,
    path: REFRESH_COOKIE_PATH,
  });
  response.cookies.set({
    name: SESSION_MARKER_COOKIE_NAME,
    value: "1",
    httpOnly: false,
    secure: isHttps,
    sameSite: "lax",
    maxAge: SESSION_MARKER_MAX_AGE,
    path: "/",
  });
  return response;
}
