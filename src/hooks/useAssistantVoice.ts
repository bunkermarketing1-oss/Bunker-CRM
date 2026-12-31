"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

/** Frases naturales con las que el usuario indica que terminó la conversación de voz. */
const STOP_VOICE_PATTERNS = [
  /^(gracias[,!.\s]*)?(eso es todo|nada m[aá]s|ya est[aá]|listo gracias|hasta luego|adi[oó]s|chao|cerrar voz|detener voz|pausa|silencio)[.!?\s]*$/i,
];

const MAX_SILENT_RETRIES = 2;
const RELISTEN_DELAY_MS = 380;

export interface UseAssistantVoiceOptions {
  onTranscriptReady: (text: string) => void;
}

export interface UseAssistantVoiceResult {
  voiceSupported: boolean;
  /** `true` cuando la conversación continua manos libres está activa (escucha → responde → vuelve a escuchar). */
  continuousMode: boolean;
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  voiceError: string | null;
  speechOutputEnabled: boolean;
  setSpeechOutputEnabled: (enabled: boolean) => void;
  /** Inicia o detiene el modo de conversación continua por voz. */
  toggleContinuousVoice: () => void;
  /** Detiene por completo el modo continuo, el micrófono y la voz de respuesta. */
  stopAllVoice: () => void;
  /** Interrumpe la respuesta hablada actual y vuelve a escuchar inmediatamente. */
  interruptAndListen: () => void;
  /** Lee la respuesta en voz alta y, si el modo continuo sigue activo, reabre el micrófono al terminar. */
  handleAssistantReplyForVoice: (text: string) => void;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithSpeech;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function cleanTextForSpeech(markdown: string): string {
  return markdown
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[•\-*]\s+/gm, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isStopVoicePhrase(text: string): boolean {
  const normalized = text.trim();
  return STOP_VOICE_PATTERNS.some((rx) => rx.test(normalized));
}

/**
 * Voz continua bidireccional para Bunker Assistant (estilo ChatGPT Voice / Siri):
 * - Activa conversación manos libres con 1 toque: escuchas → envía → responde hablando → vuelve a escuchar.
 * - Soporta dictado en vivo (Web Speech API en Chrome/Edge/Android/iPhone) + respaldo MediaRecorder.
 * - Se detiene limpiamente al tocar Detener, al cerrar, al escribir o tras silencio prolongado.
 */
export function useAssistantVoice({ onTranscriptReady }: UseAssistantVoiceOptions): UseAssistantVoiceResult {
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speechOutputEnabled, setSpeechOutputEnabled] = useState(true);

  const continuousModeRef = useRef(false);
  const speechOutputEnabledRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalBufferRef = useRef("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const silentRetriesRef = useRef(0);
  const hadFatalErrorRef = useRef(false);
  const relistenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTranscriptReadyRef = useRef(onTranscriptReady);
  onTranscriptReadyRef.current = onTranscriptReady;

  useEffect(() => {
    speechOutputEnabledRef.current = speechOutputEnabled;
  }, [speechOutputEnabled]);

  useEffect(() => {
    const hasSpeechApi = Boolean(getSpeechRecognitionCtor());
    const hasRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    setVoiceSupported(hasSpeechApi || hasRecorder);
  }, []);

  const clearRelistenTimer = useCallback(() => {
    if (relistenTimerRef.current) {
      clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Silencioso
      }
    }
    setIsSpeaking(false);
  }, []);

  const releaseMediaStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const stopActiveCapture = useCallback(() => {
    clearRelistenTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Silencioso
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseMediaStream();
      }
    }
    setIsListening(false);
    setInterimTranscript("");
    finalBufferRef.current = "";
  }, [clearRelistenTimer, releaseMediaStream]);

  const stopAllVoice = useCallback(() => {
    continuousModeRef.current = false;
    setContinuousMode(false);
    silentRetriesRef.current = 0;
    stopActiveCapture();
    stopSpeaking();
  }, [stopActiveCapture, stopSpeaking]);

  // Limpiar recursos al desmontar
  useEffect(() => {
    return () => {
      continuousModeRef.current = false;
      clearRelistenTimer();
      try {
        recognitionRef.current?.abort();
      } catch {
        // Silencioso
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Silencioso
        }
      }
      releaseMediaStream();
      stopSpeaking();
    };
  }, [clearRelistenTimer, releaseMediaStream, stopSpeaking]);

  const startRecorderFallback = useCallback(async () => {
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        setIsListening(false);
        releaseMediaStream();
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        audioChunksRef.current = [];
        if (blob.size < 400) return;

        setIsTranscribing(true);
        try {
          const form = new FormData();
          form.append("audio", blob, blob.type.includes("mp4") ? "voice.m4a" : "voice.webm");
          const res = await fetch("/api/ai/transcribe", { method: "POST", body: form });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json.success || !json.text) {
            setVoiceError(json.error || "No se pudo transcribir el audio.");
            continuousModeRef.current = false;
            setContinuousMode(false);
          } else {
            onTranscriptReadyRef.current(json.text);
          }
        } catch {
          setVoiceError("Error de conexión al transcribir tu voz.");
          continuousModeRef.current = false;
          setContinuousMode(false);
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsListening(true);
    } catch {
      releaseMediaStream();
      continuousModeRef.current = false;
      setContinuousMode(false);
      setVoiceError("No pudimos acceder al micrófono. Verifica el permiso del navegador.");
    }
  }, [releaseMediaStream]);

  const startListeningOnce = useCallback(() => {
    clearRelistenTimer();
    stopSpeaking();
    setVoiceError(null);
    setInterimTranscript("");
    finalBufferRef.current = "";
    hadFatalErrorRef.current = false;

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startRecorderFallback();
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = "es-CO";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let interim = "";
        let finalized = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || "";
          if (res.isFinal) {
            finalized += text;
          } else {
            interim += text;
          }
        }
        if (finalized) {
          finalBufferRef.current = `${finalBufferRef.current} ${finalized}`.trim();
        }
        setInterimTranscript(`${finalBufferRef.current} ${interim}`.trim());
      };

      rec.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          hadFatalErrorRef.current = true;
          continuousModeRef.current = false;
          setContinuousMode(false);
          setVoiceError(
            "Permiso de micrófono bloqueado. Actívalo en los ajustes del navegador para hablar con Bunker Assistant."
          );
        } else if (event.error === "no-speech") {
          // En modo continuo permitimos un par de pausas en silencio antes de pausar automáticamente.
          if (!continuousModeRef.current) {
            setVoiceError("No escuché voz. Toca el micrófono e intenta de nuevo.");
          }
        } else if (event.error !== "aborted") {
          hadFatalErrorRef.current = true;
          continuousModeRef.current = false;
          setContinuousMode(false);
          setVoiceError("No se pudo iniciar el reconocimiento de voz. Puedes escribir abajo.");
        }
      };

      rec.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        const transcript = finalBufferRef.current.trim();
        finalBufferRef.current = "";
        setInterimTranscript("");

        if (transcript) {
          silentRetriesRef.current = 0;
          if (isStopVoicePhrase(transcript)) {
            continuousModeRef.current = false;
            setContinuousMode(false);
            return;
          }
          onTranscriptReadyRef.current(transcript);
          return;
        }

        // Si el usuario guardó silencio estando en modo continuo, reintentar suavemente antes de pausar.
        if (continuousModeRef.current && !hadFatalErrorRef.current) {
          if (silentRetriesRef.current < MAX_SILENT_RETRIES) {
            silentRetriesRef.current += 1;
            relistenTimerRef.current = setTimeout(() => {
              if (continuousModeRef.current) {
                startListeningOnce();
              }
            }, 300);
          } else {
            silentRetriesRef.current = 0;
            continuousModeRef.current = false;
            setContinuousMode(false);
          }
        }
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      void startRecorderFallback();
    }
  }, [clearRelistenTimer, startRecorderFallback, stopSpeaking]);

  const scheduleNextListen = useCallback(() => {
    clearRelistenTimer();
    if (!continuousModeRef.current) return;
    // Pequeña pausa de 380 ms tras hablar para que el micrófono no capture el eco final del altavoz.
    relistenTimerRef.current = setTimeout(() => {
      if (continuousModeRef.current) {
        startListeningOnce();
      }
    }, RELISTEN_DELAY_MS);
  }, [clearRelistenTimer, startListeningOnce]);

  const toggleContinuousVoice = useCallback(() => {
    // Si estamos grabando en fallback de MediaRecorder, tocar de nuevo envía la grabación.
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      return;
    }

    if (continuousModeRef.current || isListening) {
      stopAllVoice();
      return;
    }

    if (isTranscribing) return;
    continuousModeRef.current = true;
    setContinuousMode(true);
    silentRetriesRef.current = 0;
    startListeningOnce();
  }, [isListening, isTranscribing, startListeningOnce, stopAllVoice]);

  const interruptAndListen = useCallback(() => {
    if (!voiceSupported) return;
    stopSpeaking();
    continuousModeRef.current = true;
    setContinuousMode(true);
    silentRetriesRef.current = 0;
    startListeningOnce();
  }, [voiceSupported, stopSpeaking, startListeningOnce]);

  const handleAssistantReplyForVoice = useCallback(
    (rawText: string) => {
      if (!continuousModeRef.current) return;

      const canSpeak =
        speechOutputEnabledRef.current &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window;
      const clean = cleanTextForSpeech(rawText);

      if (!canSpeak || !clean) {
        scheduleNextListen();
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const spoken = clean.length > 480 ? `${clean.slice(0, 480)}…` : clean;
        const utterance = new SpeechSynthesisUtterance(spoken);
        utterance.lang = "es-CO";
        utterance.rate = 1.04;

        const voices = window.speechSynthesis.getVoices();
        const spanishVoice =
          voices.find((v) => /^es-(CO|MX|US|419)/i.test(v.lang)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith("es"));
        if (spanishVoice) utterance.voice = spanishVoice;

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          setIsSpeaking(false);
          scheduleNextListen();
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          scheduleNextListen();
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
        scheduleNextListen();
      }
    },
    [scheduleNextListen]
  );

  return {
    voiceSupported,
    continuousMode,
    isListening,
    isTranscribing,
    isSpeaking,
    interimTranscript,
    voiceError,
    speechOutputEnabled,
    setSpeechOutputEnabled,
    toggleContinuousVoice,
    stopAllVoice,
    interruptAndListen,
    handleAssistantReplyForVoice,
  };
}
