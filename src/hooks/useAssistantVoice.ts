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

export interface UseAssistantVoiceOptions {
  onTranscriptReady: (text: string) => void;
}

export interface UseAssistantVoiceResult {
  voiceSupported: boolean;
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  voiceError: string | null;
  speechOutputEnabled: boolean;
  setSpeechOutputEnabled: (enabled: boolean) => void;
  toggleListening: () => void;
  stopListening: () => void;
  speakReply: (text: string) => void;
  stopSpeaking: () => void;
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

/**
 * Voz bidireccional para Bunker Assistant estilo Siri:
 * - Dictado en vivo en español con Web Speech API (Chrome, Edge, Android y Safari/iPhone).
 * - Respaldo automático con MediaRecorder → `/api/ai/transcribe` en navegadores sin Web Speech API.
 * - Lectura en voz alta opcional (SpeechSynthesis en español).
 */
export function useAssistantVoice({ onTranscriptReady }: UseAssistantVoiceOptions): UseAssistantVoiceResult {
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speechOutputEnabled, setSpeechOutputEnabled] = useState(true);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalBufferRef = useRef("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const onTranscriptReadyRef = useRef(onTranscriptReady);
  onTranscriptReadyRef.current = onTranscriptReady;

  useEffect(() => {
    const hasSpeechApi = Boolean(getSpeechRecognitionCtor());
    const hasRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    setVoiceSupported(hasSpeechApi || hasRecorder);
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

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Silencioso
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseMediaStream();
      }
    }
  }, [releaseMediaStream]);

  // Limpiar micrófono y síntesis al desmontar
  useEffect(() => {
    return () => {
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
  }, [releaseMediaStream, stopSpeaking]);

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
          } else {
            onTranscriptReadyRef.current(json.text);
          }
        } catch {
          setVoiceError("Error de conexión al transcribir tu voz.");
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsListening(true);
    } catch {
      releaseMediaStream();
      setVoiceError("No pudimos acceder al micrófono. Verifica el permiso del navegador.");
    }
  }, [releaseMediaStream]);

  const startListening = useCallback(() => {
    stopSpeaking();
    setVoiceError(null);
    setInterimTranscript("");
    finalBufferRef.current = "";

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
          setVoiceError("Permiso de micrófono bloqueado. Actívalo en los ajustes del navegador para hablar con Bunker Assistant.");
        } else if (event.error === "no-speech") {
          setVoiceError("No escuché voz. Toca el orbe e intenta de nuevo.");
        } else if (event.error !== "aborted") {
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
          onTranscriptReadyRef.current(transcript);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      void startRecorderFallback();
    }
  }, [startRecorderFallback, stopSpeaking]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else if (!isTranscribing) {
      startListening();
    }
  }, [isListening, isTranscribing, startListening, stopListening]);

  const speakReply = useCallback(
    (rawText: string) => {
      if (!speechOutputEnabled) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const clean = cleanTextForSpeech(rawText);
      if (!clean) return;

      try {
        window.speechSynthesis.cancel();
        // Limitar lectura hablada a un resumen ágil si la respuesta es muy larga
        const spoken = clean.length > 420 ? `${clean.slice(0, 420)}…` : clean;
        const utterance = new SpeechSynthesisUtterance(spoken);
        utterance.lang = "es-CO";
        utterance.rate = 1.04;

        const voices = window.speechSynthesis.getVoices();
        const spanishVoice =
          voices.find((v) => /^es-(CO|MX|US|419)/i.test(v.lang)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith("es"));
        if (spanishVoice) utterance.voice = spanishVoice;

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);

        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [speechOutputEnabled]
  );

  return {
    voiceSupported,
    isListening,
    isTranscribing,
    isSpeaking,
    interimTranscript,
    voiceError,
    speechOutputEnabled,
    setSpeechOutputEnabled,
    toggleListening,
    stopListening,
    speakReply,
    stopSpeaking,
  };
}
