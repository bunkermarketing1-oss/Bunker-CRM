"use client";

import React, { useCallback, useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import CommandPalette from "./CommandPalette";
import { OWNER_ONLY_ROUTES, navigationFor } from "./navigation";
import AiAssistantModal from "@/components/modals/AiAssistantModal";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePathname, useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants/routes";

/** Estructura de las páginas autenticadas: menú lateral, barra superior, búsqueda ⌘K y Copiloto IA. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { language } = useLanguage();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const isClient = Boolean(user?.isClientUser);
  const pathname = usePathname();
  const router = useRouter();

  // Un vendedor no entra a las secciones del dueño aunque escriba la dirección: vuelve al inicio.
  // (La API tampoco le entrega esos datos; esto solo evita mostrarle una pantalla vacía.)
  const isSellerOnOwnerRoute =
    isClient &&
    !user?.isClientOwner &&
    OWNER_ONLY_ROUTES.some((route) => pathname === route || pathname?.startsWith(`${route}/`));
  useEffect(() => {
    if (isSellerOnOwnerRoute) router.replace(ROUTES.DASHBOARD);
  }, [isSellerOnOwnerRoute, router]);

  const closeMenu = useCallback(() => setIsMenuOpen(false), []);
  const closeSearch = useCallback(() => setIsSearchOpen(false), []);
  const openAiModal = useCallback(() => setIsAiModalOpen(true), []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="flex">
      <Sidebar isOpen={isMenuOpen} onClose={closeMenu} onOpenAiModal={openAiModal} />

      <div className="flex-1 min-w-0 lg:ml-64 flex flex-col min-h-screen">
        <Topbar onOpenMenu={() => setIsMenuOpen(true)} onOpenSearch={() => setIsSearchOpen(true)} />
        <main className="flex-1 mt-16 p-4 sm:p-6 lg:p-8 max-w-[1500px] w-full mx-auto">{isSellerOnOwnerRoute ? null : children}</main>
      </div>

      <CommandPalette
        isOpen={isSearchOpen}
        onClose={closeSearch}
        sections={navigationFor(user)}
        language={language}
        onOpenAiModal={isClient ? undefined : openAiModal}
      />
      <AiAssistantModal isOpen={isAiModalOpen} onClose={() => setIsAiModalOpen(false)} />
    </div>
  );
}
