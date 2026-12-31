import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isClientOwnerRole, isClientRole } from "@/lib/roles";
import { SESSION_MARKER_COOKIE_NAME } from "@/lib/constants/auth";

const AUTH_COOKIE_NAME = "bunker_session";


// Helper to check if a JWT is structurally valid and not expired
function isTokenValid(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;

    // Decode JWT payload (base64url)
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    const payload = JSON.parse(jsonPayload);

    // Check expiration if present
    if (payload.exp && typeof payload.exp === "number") {
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (payload.exp <= nowSeconds) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

interface JwtPayloadLike {
  exp?: number;
  user_metadata?: {
    role?: string;
    clientId?: string | null;
  };
}

function getJwtPayload(token: string): JwtPayloadLike | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    const parsed: unknown = JSON.parse(jsonPayload);
    return typeof parsed === "object" && parsed !== null ? (parsed as JwtPayloadLike) : null;
  } catch {
    return null;
  }
}

const STANDALONE_PUBLIC_PATHS = [
  "/privacy",
  "/terms",
  "/data-deletion",
  "/politica-de-privacidad",
  "/terminos-y-condiciones",
  "/eliminacion-de-datos",
  "/sms-consent",
  "/api/public/sms-consent",
  "/citas",
  "/api/public/booking",
  "/api/integrations/twilio",
  "/api/integrations/meta/webhook",
  "/api/integrations/meta/data-deletion",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Ignore static assets, internal Next.js files, public images and public legal pages
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth") ||
    pathname === "/favicon.ico" ||
    pathname === "/bunker-logo.png" ||
    pathname.includes(".") ||
    STANDALONE_PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const tokenPayload = sessionCookie ? getJwtPayload(sessionCookie) : null;
  // Con el acceso vencido pero la sesión renovable, la página carga y el navegador pide uno nuevo (/api/auth/refresh);
  // mandar a iniciar sesión cada hora era lo que sacaba a la gente en pleno trabajo. Las APIs siguen exigiendo token.
  const hasRenewableSession = Boolean(request.cookies.get(SESSION_MARKER_COOKIE_NAME)?.value);
  const isAuthenticated = Boolean(sessionCookie && isTokenValid(sessionCookie)) || hasRenewableSession;

  // 2. Handle root route "/"
  if (pathname === "/") {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    } else {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  // 3. Handle login page access
  if (pathname === "/login") {
    // Si se solicita relogin explícito o viene de sesión expirada, limpiar cookies y permitir login
    if (request.nextUrl.searchParams.has("relogin") || request.nextUrl.searchParams.has("logout")) {
      const response = NextResponse.next();
      response.cookies.delete(AUTH_COOKIE_NAME);
      response.cookies.delete(SESSION_MARKER_COOKIE_NAME);
      return response;
    }
    if (isAuthenticated) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
    return NextResponse.next();
  }

  // 4. For private CRM / app pages
  const isProtectedPath =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/inbox") ||
    pathname.startsWith("/crm") ||
    pathname.startsWith("/marketing") ||
    pathname.startsWith("/messaging") ||
    pathname.startsWith("/automations") ||
    pathname.startsWith("/reports") ||
    pathname.startsWith("/campaigns") ||
    pathname.startsWith("/team") ||
    pathname.startsWith("/settings");

  if (isProtectedPath) {
    if (!isAuthenticated) {
      const loginUrl = new URL("/login", request.url);
      if (pathname !== "/dashboard" && pathname.startsWith("/") && !pathname.startsWith("//")) {
        loginUrl.searchParams.set("callbackUrl", pathname);
      }
      return NextResponse.redirect(loginUrl);
    }

    // 5. Client role redirection from internal Bunker Agency admin pages
    // Sin rol en los metadatos no se asume cliente: normalizeRole trata el vacío como ADMIN y
    // aquí solo se redirige; la autorización real la hace cada ruta con la sesión del servidor.
    const userRole = tokenPayload?.user_metadata?.role;
    const hasClientId = Boolean(tokenPayload?.user_metadata?.clientId);
    // Incluye CLIENT_OWNER: el dueño tampoco entra a las páginas internas de Bunker.
    const isClientUser = (Boolean(userRole) && isClientRole(userRole)) || hasClientId;
    const isPlainSeller = isClientUser && !isClientOwnerRole(userRole);

    const isAdminOnlyPath =
      pathname.startsWith("/marketing") ||
      pathname.startsWith("/automations");

    const isSupervisorOnlyPath =
      pathname.startsWith("/team/live") ||
      pathname.startsWith("/team/users");

    if ((isClientUser && isAdminOnlyPath) || (isPlainSeller && isSupervisorOnlyPath)) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
