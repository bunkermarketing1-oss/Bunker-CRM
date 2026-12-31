/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState } from "react";
import { AlertCircle, ExternalLink, FileText, Film, Instagram } from "lucide-react";
import {
  classifyInboxMediaUrl,
  describeInstagramLink,
  describeLegacyPlaceholder,
  getMediaFilenameFromUrl,
  isMetaCdnMediaUrl,
} from "@/lib/inbox-media-url";

interface MessageContentProps {
  body: string;
  isOutbound: boolean;
}

const URL_SPLIT_RE = /(https?:\/\/[^\s]+)/g;
const SINGLE_URL_RE = /^https?:\/\/[^\s]+$/i;

function ExpiredMediaNotice({ label, isOutbound }: { label: string; isOutbound: boolean }) {
  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] italic border ${
        isOutbound
          ? "bg-white/10 text-white/80 border-white/15 dark:bg-black/10 dark:text-[#121417]/80 dark:border-black/10"
          : "bg-[#F8F9FA] dark:bg-[#121417] text-[#667085] dark:text-[#94A3B8] border-[#E2E5EB] dark:border-[#2A2E37]"
      }`}
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0 opacity-75" />
      <span>{label}</span>
    </div>
  );
}

/**
 * Renderiza URLs sin extensión del CDN de Meta (`lookaside.fbsbx.com/ig_messaging_cdn/` y similares):
 * intenta imagen → si falla (p. ej. es video/mp4 o audio/mp4) pasa a reproductor de video → si no tiene
 * pista de video (`videoWidth === 0`) pasa a reproductor de audio → si expiró muestra aviso franco.
 */
function DynamicMetaMedia({ url, isOutbound }: { url: string; isOutbound: boolean }) {
  const [stage, setStage] = useState<"img" | "video" | "audio" | "expired">("img");
  const [loaded, setLoaded] = useState(false);

  React.useEffect(() => {
    setStage("img");
    setLoaded(false);
  }, [url]);

  if (stage === "expired") {
    return <ExpiredMediaNotice label="Archivo multimedia expirado en Meta" isOutbound={isOutbound} />;
  }

  if (stage === "audio") {
    return (
      <div className="my-1.5 p-1 bg-black/5 dark:bg-white/5 rounded-lg">
        <audio
          controls
          src={url}
          className="w-full max-w-xs h-8"
          preload="metadata"
          onError={() => setStage("expired")}
        />
      </div>
    );
  }

  if (stage === "video") {
    return (
      <div className="my-1.5">
        <video
          controls
          playsInline
          src={url}
          preload="metadata"
          className="rounded-lg max-h-72 w-auto max-w-full border border-black/10 bg-black"
          onLoadedMetadata={(e) => {
            // Las notas de voz de Instagram/Messenger vienen en mp4 sin pista de video: cambiar a reproductor de audio.
            if (e.currentTarget.videoWidth === 0) {
              setStage("audio");
            }
          }}
          onError={() => setStage("expired")}
        />
      </div>
    );
  }

  return (
    <div className="relative group/img my-1">
      <img
        src={url}
        alt="Archivo multimedia"
        referrerPolicy="no-referrer"
        className={`rounded-lg max-h-72 w-auto max-w-full object-cover border border-black/10 cursor-pointer hover:opacity-95 transition-opacity shadow-xs ${
          loaded ? "" : "min-h-[120px] min-w-[160px] bg-black/5 dark:bg-white/10"
        }`}
        onLoad={() => setLoaded(true)}
        onClick={() => window.open(url, "_blank")}
        onError={() => setStage("video")}
      />
      <button
        type="button"
        onClick={() => window.open(url, "_blank")}
        className="absolute bottom-2 right-2 bg-black/70 hover:bg-black/90 text-white rounded-md px-2 py-1 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center gap-1 text-[10px]"
        title="Ver imagen en tamaño completo"
      >
        <ExternalLink className="w-3 h-3" />
        <span>Ampliar</span>
      </button>
    </div>
  );
}

function SafeImageAttachment({ url, isOutbound }: { url: string; isOutbound: boolean }) {
  const [fallback, setFallback] = useState<"img" | "video" | "expired">("img");
  const [loaded, setLoaded] = useState(false);

  React.useEffect(() => {
    setFallback("img");
    setLoaded(false);
  }, [url]);

  if (fallback === "expired") {
    return <ExpiredMediaNotice label="Imagen expirada o no disponible" isOutbound={isOutbound} />;
  }

  if (fallback === "video") {
    return (
      <div className="my-1.5">
        <video
          controls
          playsInline
          src={url}
          preload="metadata"
          className="rounded-lg max-h-72 w-auto max-w-full border border-black/10 bg-black"
          onError={() => setFallback("expired")}
        />
      </div>
    );
  }

  return (
    <div className="relative group/img my-1">
      <img
        src={url}
        alt="Fotografía adjunta"
        referrerPolicy="no-referrer"
        className={`rounded-lg max-h-72 w-auto max-w-full object-cover border border-black/10 cursor-pointer hover:opacity-95 transition-opacity shadow-xs ${
          loaded ? "" : "min-h-[120px] min-w-[160px] bg-black/5 dark:bg-white/10"
        }`}
        onLoad={() => setLoaded(true)}
        onClick={() => window.open(url, "_blank")}
        onError={() => setFallback(isMetaCdnMediaUrl(url) ? "video" : "expired")}
      />
      <button
        type="button"
        onClick={() => window.open(url, "_blank")}
        className="absolute bottom-2 right-2 bg-black/70 hover:bg-black/90 text-white rounded-md px-2 py-1 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center gap-1 text-[10px]"
        title="Ver imagen en tamaño completo"
      >
        <ExternalLink className="w-3 h-3" />
        <span>Ampliar</span>
      </button>
    </div>
  );
}

function SafeVideoAttachment({ url, isOutbound }: { url: string; isOutbound: boolean }) {
  const [failed, setFailed] = useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [url]);

  if (failed) {
    return <ExpiredMediaNotice label="Video expirado o no disponible" isOutbound={isOutbound} />;
  }

  return (
    <div className="my-1.5">
      <video
        controls
        playsInline
        src={url}
        preload="metadata"
        className="rounded-lg max-h-72 w-auto max-w-full border border-black/10 bg-black"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function SafeAudioAttachment({ url, isOutbound }: { url: string; isOutbound: boolean }) {
  const [failed, setFailed] = useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [url]);

  if (failed) {
    return <ExpiredMediaNotice label="Audio expirado o no disponible" isOutbound={isOutbound} />;
  }

  return (
    <div className="my-1.5 p-1 bg-black/5 dark:bg-white/5 rounded-lg">
      <audio
        controls
        src={url}
        className="w-full max-w-xs h-8"
        preload="metadata"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

/** Renderiza texto y archivos multimedia (imágenes, videos, audios, reels y documentos) de un mensaje del inbox. */
export function MessageContent({ body, isOutbound }: MessageContentProps) {
  if (!body) return null;

  const legacyLabel = describeLegacyPlaceholder(body);
  if (legacyLabel) {
    return <ExpiredMediaNotice label={legacyLabel} isOutbound={isOutbound} />;
  }

  const parts = body.split(URL_SPLIT_RE);

  return (
    <div className="space-y-2">
      {parts.map((part, idx) => {
        if (SINGLE_URL_RE.test(part)) {
          // Limpiar paréntesis o signos de puntuación pegados al final de un enlace dentro de texto normal.
          const cleanUrl = part.replace(/[)\],.;]+$/, "");
          const trailingPunct = part.slice(cleanUrl.length);
          const kind = classifyInboxMediaUrl(cleanUrl);

          if (kind === "expired_whatsapp") {
            return <ExpiredMediaNotice key={idx} label="Archivo de WhatsApp no disponible" isOutbound={isOutbound} />;
          }
          if (kind === "image") {
            return <SafeImageAttachment key={cleanUrl + idx} url={cleanUrl} isOutbound={isOutbound} />;
          }
          if (kind === "video") {
            return <SafeVideoAttachment key={cleanUrl + idx} url={cleanUrl} isOutbound={isOutbound} />;
          }
          if (kind === "audio") {
            return <SafeAudioAttachment key={cleanUrl + idx} url={cleanUrl} isOutbound={isOutbound} />;
          }
          if (kind === "meta_dynamic") {
            return <DynamicMetaMedia key={cleanUrl + idx} url={cleanUrl} isOutbound={isOutbound} />;
          }
          if (kind === "instagram_link") {
            const label = describeInstagramLink(cleanUrl);
            const isReel = cleanUrl.toLowerCase().includes("/reel");
            return (
              <a
                key={idx}
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-medium transition my-1 max-w-full overflow-hidden ${
                  isOutbound
                    ? "bg-white/10 hover:bg-white/20 text-white dark:text-[#121417] border-white/20 dark:border-black/15"
                    : "bg-[#F8F9FA] dark:bg-[#121417] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2229] text-[#101828] dark:text-white border-[#EAECF0] dark:border-[#2A2E37]"
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-pink-500/15 flex items-center justify-center shrink-0">
                  {isReel ? (
                    <Film className="w-4 h-4 text-pink-500" />
                  ) : (
                    <Instagram className="w-4 h-4 text-pink-500" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate font-semibold text-[11px]">{label}</p>
                  <p className="text-[10px] opacity-70">Abrir en Instagram</p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </a>
            );
          }

          const fileName = getMediaFilenameFromUrl(cleanUrl);
          return (
            <React.Fragment key={idx}>
              <a
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs font-medium transition my-1 max-w-full overflow-hidden ${
                  isOutbound
                    ? "bg-white/10 hover:bg-white/20 text-white dark:text-[#121417] border-white/20 dark:border-black/15"
                    : "bg-[#F8F9FA] dark:bg-[#121417] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2229] text-[#101828] dark:text-white border-[#EAECF0] dark:border-[#2A2E37]"
                }`}
              >
                <div className="w-8 h-8 rounded-md bg-amber-500/10 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-amber-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate font-semibold text-[11px]">{fileName}</p>
                  <p className="text-[10px] opacity-70">Clic para abrir o descargar</p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </a>
              {trailingPunct && <span className="sr-only">{trailingPunct}</span>}
            </React.Fragment>
          );
        }

        const trimmed = part.trim();
        if (!trimmed) return null;
        return (
          <p key={idx} className="whitespace-pre-wrap leading-relaxed">
            {part}
          </p>
        );
      })}
    </div>
  );
}
