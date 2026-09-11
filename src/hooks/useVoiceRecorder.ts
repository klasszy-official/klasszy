"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceRecorderState =
  | "idle"
  | "requesting_permission"
  | "recording"
  | "stopping"
  | "error";

export type VoiceRecordingResult = {
  file: File;
  durationSec: number;
  mimeType: string;
};

const MAX_DURATION_SEC = 60;
const MIN_DURATION_SEC = 0.8;
const AUDIO_BITRATE = 40000;

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function extensionForMime(mime: string): string {
  if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"
  );
}

export function useVoiceRecorder() {
  const [state, setState] = useState<VoiceRecorderState>("idle");
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [supported] = useState(() => isVoiceRecordingSupported());

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelRequestedRef = useRef(false);
  const resolveStopRef = useRef<((result: VoiceRecordingResult | null) => void) | null>(null);
  const lastResultRef = useRef<VoiceRecordingResult | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }, []);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;
    chunksRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      cleanupStream();
    };
  }, [clearTimers, cleanupStream]);

  const finishRecording = useCallback(
    (cancelled: boolean) => {
      clearTimers();
      const mimeType = mediaRecorderRef.current?.mimeType || pickMimeType() || "audio/webm";
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      const chunks = chunksRef.current.slice();
      cleanupStream();

      if (cancelled || elapsed < MIN_DURATION_SEC || chunks.length === 0) {
        setState("idle");
        setDurationSec(0);
        lastResultRef.current = null;
        resolveStopRef.current?.(null);
        resolveStopRef.current = null;
        return;
      }

      const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
      const ext = extensionForMime(mimeType);
      const file = new File([blob], `voice-${Date.now()}.${ext}`, {
        type: blob.type || mimeType.split(";")[0],
      });

      const result: VoiceRecordingResult = {
        file,
        durationSec: Math.max(1, Math.round(elapsed)),
        mimeType: file.type,
      };

      setState("idle");
      setDurationSec(0);
      lastResultRef.current = result;
      resolveStopRef.current?.(result);
      resolveStopRef.current = null;
    },
    [clearTimers, cleanupStream]
  );

  const startRecording = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!supported) {
      const msg = "Voice recording is not supported on this device.";
      setError(msg);
      setState("error");
      return { ok: false, error: msg };
    }
    if (state === "recording" || state === "requesting_permission" || state === "stopping") {
      return { ok: false };
    }

    setError(null);
    cancelRequestedRef.current = false;
    lastResultRef.current = null;
    setState("requesting_permission");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: AUDIO_BITRATE })
        : new MediaRecorder(stream, { audioBitsPerSecond: AUDIO_BITRATE });

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        finishRecording(cancelRequestedRef.current);
      };
      recorder.onerror = () => {
        setError("Recording failed. Please try again.");
        setState("error");
        cancelRequestedRef.current = true;
        clearTimers();
        cleanupStream();
        resolveStopRef.current?.(null);
        resolveStopRef.current = null;
      };

      mediaRecorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setDurationSec(0);
      recorder.start(250);
      setState("recording");

      timerRef.current = setInterval(() => {
        setDurationSec((Date.now() - startedAtRef.current) / 1000);
      }, 200);

      maxTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current?.state === "recording") {
          setState("stopping");
          mediaRecorderRef.current.stop();
        }
      }, MAX_DURATION_SEC * 1000);

      return { ok: true };
    } catch (err) {
      cleanupStream();
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      const msg = denied
        ? "Microphone permission is required to record voice messages."
        : "Could not access the microphone. Please try again.";
      setError(msg);
      setState("error");
      return { ok: false, error: msg };
    }
  }, [supported, state, finishRecording, clearTimers, cleanupStream]);

  const stopRecording = useCallback((): Promise<VoiceRecordingResult | null> => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        const cached = lastResultRef.current;
        lastResultRef.current = null;
        setState("idle");
        resolve(cached);
        return;
      }
      lastResultRef.current = null;
      resolveStopRef.current = resolve;
      cancelRequestedRef.current = false;
      setState("stopping");
      try {
        recorder.stop();
      } catch {
        finishRecording(true);
        resolve(null);
      }
    });
  }, [finishRecording]);

  const cancelRecording = useCallback(() => {
    cancelRequestedRef.current = true;
    lastResultRef.current = null;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      setState("stopping");
      try {
        recorder.stop();
      } catch {
        finishRecording(true);
      }
    } else {
      clearTimers();
      cleanupStream();
      setState("idle");
      setDurationSec(0);
    }
  }, [clearTimers, cleanupStream, finishRecording]);

  const resetError = useCallback(() => {
    setError(null);
    setState("idle");
  }, []);

  return {
    state,
    durationSec,
    error,
    supported,
    maxDurationSec: MAX_DURATION_SEC,
    startRecording,
    stopRecording,
    cancelRecording,
    resetError,
  };
}
