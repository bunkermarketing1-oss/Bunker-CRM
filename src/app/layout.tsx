"use client";

import "./globals.css";
import React, { Suspense } from "react";
import { usePathname } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { LanguageProvider } from "@/context/LanguageContext";
import { ROUTES } from "@/lib/constants/routes";
import { inter } from "@/lib/fonts";
import { useReloadOnStaleBuild } from "@/hooks/useReloadOnStaleBuild";
import { useRegisterPwa } from "@/hooks/useRegisterPwa";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  useReloadOnStaleBuild();
  useRegisterPwa();
  const isStandalonePage =
    pathname === ROUTES.LOGIN ||
    pathname === ROUTES.PRIVACY ||
    pathname === ROUTES.TERMS ||
    pathname === ROUTES.DATA_DELETION ||
    pathname === ROUTES.SMS_CONSENT ||
    pathname === "/sms-consent" ||
    pathname.startsWith("/sms-consent") ||
    pathname === "/politica-de-privacidad" ||
    pathname === "/terminos-y-condiciones" ||
    pathname === "/eliminacion-de-datos" ||
    pathname.startsWith("/citas");

  return (
    <html lang="es" className={inter.variable}>
      <head>
        <title>Bunker App</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta
          name="description"
          content="Bunker App — CRM comercial, bandeja omnicanal, llamadas y automatización."
        />
        <meta name="application-name" content="Bunker App" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Bunker App" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="theme-color" content="#073B2E" />
        <link rel="manifest" href="/manifest.json?v=2" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png?v=2" />
      </head>
      <body className="bg-[#ECEEF2] text-[#121417] min-h-screen">
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              {/* La marca activa vive en la dirección (?clientId=) y la leen la barra lateral, el buscador y casi todas las
                  pantallas con useSearchParams, que Next exige dentro de un Suspense para poder compilar las páginas. */}
              <Suspense fallback={null}>
                {isStandalonePage ? (
                  children
                ) : (
                  <AppShell>{children}</AppShell>
                )}
              </Suspense>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
