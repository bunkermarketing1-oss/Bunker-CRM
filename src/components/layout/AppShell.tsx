"use client";

import React, { useCallback, useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import MobileBottomNav from "./MobileBottomNav";
import MobileMoreSheet from "./MobileMoreSheet";
import CommandPalette from "./CommandPalette";
import { OWNER_ONLY_ROUTES, navigationFor } from "./navigation";
import AiAssistantModal from "@/components/modals/AiAssistantModal";
import { BunkerAssistantFab } from "@/components/assistant/BunkerAssistantFab";
import { PwaInstallBanner } from "@/components/pwa/PwaInstallBanner";
import { PwaInstallGuideModal } from "@/components/pwa/PwaInstallGuideModal";
import { GlobalCallOverlay } from "@/components/calls/GlobalCallOverlay";
import { VoiceCallProvider } from "@/context/VoiceCallContext";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useActiveClientId } from "@/hooks/useActiveClientId";
import { useClientOptions } from "@/hooks/useClientOptions";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { usePathname, useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants/routes";

/** Estructura de las páginas autenticadas: menú lateral, barra superior, llamadas persistentes, búsqueda ⌘K y Bunker Assistant. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <VoiceCallProvider>
      <AppShellContent>{children}</AppShellContent>
      <GlobalCallOverlay />
    </VoiceCallProvider>
  );
}

function AppShellContent({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { language } = useLanguage();
  const activeClientId = useActiveClientId();
  const clients = useClientOptions();
  const pwa = usePwaInstall();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);
  const isClient = Boolean(user?.isClientUser);
  const activeClientName = isClient
    ? user?.clientName || null
    : activeClientId
    ? clients.find((c) => c.id === activeClientId)?.name ?? null
    : null;
  const pathname = usePathname();
  const router = useRouter();
  const isInboxRoute = Boolean(pathname?.startsWith(ROUTES.INBOX));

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
  const closeMore = useCallback(() => setIsMoreOpen(false), []);
  const toggleMore = useCallback(() => setIsMoreOpen((open) => !open), []);
  const closeSearch = useCallback(() => setIsSearchOpen(false), []);
  const openAiModal = useCallback(() => setIsAiModalOpen(true), []);
  const openInstallGuide = useCallback(() => setIsInstallGuideOpen(true), []);
  const closeInstallGuide = useCallback(() => setIsInstallGuideOpen(false), []);
  const installGuideHandler = pwa.ready && !pwa.isStandalone ? openInstallGuide : undefined;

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
      <Sidebar
        isOpen={isMenuOpen}
        onClose={closeMenu}
        onOpenAiModal={openAiModal}
        onOpenInstallGuide={installGuideHandler}
      />

      <div className="flex-1 min-w-0 lg:ml-64 flex flex-col min-h-screen">
        <Topbar
          onOpenMenu={toggleMore}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenInstallGuide={installGuideHandler}
        />
        <main
          className={`flex-1 mt-16 max-w-[1500px] w-full mx-auto ${
            isInboxRoute
              ? "p-0 pb-16 lg:p-8 lg:pb-8"
              : "p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8"
          }`}
        >
          {isSellerOnOwnerRoute ? null : children}
        </main>
        <PwaInstallBanner
          visible={pwa.shouldShowBanner && !isMoreOpen && !isInstallGuideOpen && !isAiModalOpen}
          platform={pwa.platform}
          canPromptNative={pwa.canPromptNative}
          hideOnMobile={isInboxRoute}
          onDismiss={pwa.dismiss}
          onOpenGuide={openInstallGuide}
          onPromptNativeInstall={pwa.promptNativeInstall}
        />
        <BunkerAssistantFab
          visible={!isAiModalOpen && !isMoreOpen && !isInstallGuideOpen && !isSearchOpen}
          hideOnMobile={isInboxRoute}
          liftAboveBanner={pwa.shouldShowBanner && !isInboxRoute}
          onClick={openAiModal}
        />
        <MobileMoreSheet
          isOpen={isMoreOpen}
          onClose={closeMore}
          onOpenAiModal={openAiModal}
          onOpenInstallGuide={installGuideHandler}
        />
        <MobileBottomNav isMoreOpen={isMoreOpen} onToggleMore={toggleMore} />
      </div>

      <CommandPalette
        isOpen={isSearchOpen}
        onClose={closeSearch}
        sections={navigationFor(user)}
        language={language}
        onOpenAiModal={openAiModal}
      />
      <AiAssistantModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        activeClientId={activeClientId}
        activeClientName={activeClientName}
        onMutated={() => router.refresh()}
      />
      <PwaInstallGuideModal
        isOpen={isInstallGuideOpen}
        onClose={closeInstallGuide}
        platform={pwa.platform}
        isIosInAppBrowser={pwa.isIosInAppBrowser}
        canPromptNative={pwa.canPromptNative}
        onPromptNativeInstall={pwa.promptNativeInstall}
      />
    </div>
  );
}
