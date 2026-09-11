"use client";

import React, { useCallback, useState } from "react";
import { Mic, Square, X, Loader2 } from "lucide-react";
import { formatAudioDuration, isCloudinaryConfigured, uploadToCloudinary } from "@/lib/cloudinary";
import { useVoiceRecorder, type VoiceRecordingResult } from "@/hooks/useVoiceRecorder";

export type PendingVoiceAttachment = {
  attachmentUrl: string;
  attachmentType: "audio";
  audioDurationSec: number;
};

type Props = {
  /** Called when a recording is finished and uploaded — parent should attach it, not send yet. */
  onPendingChange?: (pending: PendingVoiceAttachment | null) => void;
  onError?: (message: string) => void;
  disabled?: boolean;
  className?: string;
};

export default function VoiceRecorderControl({
  onPendingChange,
  onError,
  disabled = false,
  className = "",
}: Props) {
  const {
    state,
    durationSec,
    error,
    supported,
    startRecording,
    stopRecording,
    cancelRecording,
    resetError,
  } = useVoiceRecorder();

  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState<PendingVoiceAttachment | null>(null);

  const setPendingAttachment = useCallback(
    (value: PendingVoiceAttachment | null) => {
      setPending(value);
      onPendingChange?.(value);
    },
    [onPendingChange]
  );

  const uploadRecording = useCallback(
    async (result: VoiceRecordingResult): Promise<PendingVoiceAttachment | null> => {
      if (!isCloudinaryConfigured()) {
        onError?.("Cloudinary is not configured. Voice upload is unavailable.");
        return null;
      }
      setUploading(true);
      try {
        const up = await uploadToCloudinary(result.file);
        return {
          attachmentUrl: up.secureUrl,
          attachmentType: "audio",
          audioDurationSec: result.durationSec,
        };
      } catch (e) {
        onError?.(e instanceof Error ? e.message : "Voice upload failed. Try again.");
        return null;
      } finally {
        setUploading(false);
      }
    },
    [onError]
  );

  const finishRecording = useCallback(async () => {
    const result = await stopRecording();
    if (!result) return;

    const attachment = await uploadRecording(result);
    if (!attachment) return;

    // Attach only — parent form Send button publishes the message.
    setPendingAttachment(attachment);
  }, [stopRecording, uploadRecording, setPendingAttachment]);

  const handleMicClick = async () => {
    if (disabled || uploading || !supported) return;
    if (state === "stopping") return;
    if (error) resetError();

    if (state === "recording" || state === "requesting_permission") {
      await finishRecording();
      return;
    }

    const started = await startRecording();
    if (!started.ok && started.error) onError?.(started.error);
  };

  const handleCancelClick = () => {
    cancelRecording();
  };

  const discardPending = () => setPendingAttachment(null);

  const recording = state === "recording" || state === "requesting_permission";
  const busy = uploading || state === "stopping";

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {pending && !recording && !busy && (
        <div className="flex items-center gap-2 rounded-full bg-indigo-50 border border-indigo-100 pl-3 pr-1.5 py-1">
          <Mic className="h-3.5 w-3.5 text-indigo-600" />
          <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
            Voice {formatAudioDuration(pending.audioDurationSec)}
          </span>
          <button
            type="button"
            onClick={discardPending}
            aria-label="Discard voice message"
            className="flex h-6 w-6 items-center justify-center rounded-full text-indigo-400 hover:bg-indigo-100 hover:text-indigo-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {recording && (
        <div className="flex items-center gap-2 text-[11px] font-bold text-rose-600 select-none">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
          </span>
          <span className="tabular-nums">{formatAudioDuration(durationSec)}</span>
          <button
            type="button"
            onClick={handleCancelClick}
            aria-label="Cancel recording"
            className="rounded-full bg-gray-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-gray-600 hover:bg-rose-50 hover:text-rose-600"
          >
            Cancel
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={disabled || !supported || busy}
        onClick={() => void handleMicClick()}
        aria-label={
          !supported
            ? "Voice recording not supported"
            : recording
              ? "Stop recording"
              : "Tap to record voice message"
        }
        title={
          !supported
            ? "Voice recording not supported on this device"
            : recording
              ? "Tap to stop recording"
              : "Tap to record"
        }
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
          recording
            ? "bg-rose-500 text-white scale-110 shadow-lg shadow-rose-200"
            : busy
              ? "bg-indigo-100 text-indigo-400"
              : supported
                ? "bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95"
                : "bg-gray-200 text-gray-400 cursor-not-allowed"
        }`}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : recording ? (
          <Square className="h-4 w-4 fill-current" />
        ) : (
          <Mic className="h-5 w-5" />
        )}
      </button>
    </div>
  );
}
