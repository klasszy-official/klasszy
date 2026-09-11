"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play } from "lucide-react";
import { formatAudioDuration } from "@/lib/cloudinary";

type Props = {
  url: string;
  durationSec?: number;
  className?: string;
  compact?: boolean;
};

export default function VoiceMessagePlayer({
  url,
  durationSec,
  className = "",
  compact = false,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [total, setTotal] = useState(durationSec ?? 0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const audio = new Audio(url);
    audio.preload = "metadata";
    audioRef.current = audio;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotal(Math.round(audio.duration));
      } else if (durationSec) {
        setTotal(durationSec);
      }
    };
    const onTime = () => setCurrent(audio.currentTime);
    const onEnded = () => {
      setPlaying(false);
      setCurrent(0);
      audio.currentTime = 0;
    };
    const onError = () => {
      setError("Unable to play this voice message.");
      setPlaying(false);
    };

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("durationchange", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("durationchange", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audioRef.current = null;
    };
  }, [url, durationSec]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setError(null);
    try {
      if (playing) {
        audio.pause();
        setPlaying(false);
        return;
      }
      await audio.play();
      setPlaying(true);
    } catch {
      setError("Playback failed. Check your connection and try again.");
      setPlaying(false);
    }
  };

  const onSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    const next = Number(e.target.value);
    setCurrent(next);
    if (audio) audio.currentTime = next;
  };

  const displayTotal = total > 0 ? total : durationSec ?? 0;
  const progressMax = Math.max(displayTotal, 1);

  return (
    <div
      className={`rounded-2xl border border-indigo-100 bg-indigo-50/70 px-3 py-2.5 ${
        compact ? "" : "w-full"
      } ${className}`}
      role="group"
      aria-label="Voice message"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void toggle()}
          aria-label={playing ? "Pause voice message" : "Play voice message"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <Mic className="h-3 w-3 text-indigo-500 shrink-0" aria-hidden />
            <span className="text-[10px] font-black uppercase tracking-widest text-indigo-500">
              Voice message
            </span>
            <span className="ml-auto text-[10px] font-bold tabular-nums text-indigo-700">
              {formatAudioDuration(playing || current > 0 ? current : displayTotal)}
              {displayTotal > 0 && !playing && current === 0 ? "" : ` / ${formatAudioDuration(displayTotal)}`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={progressMax}
            step={0.1}
            value={Math.min(current, progressMax)}
            onChange={onSeek}
            aria-label="Voice message progress"
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-indigo-200 accent-indigo-600"
          />
        </div>
      </div>
      {error && <p className="mt-2 text-[10px] font-medium text-rose-600">{error}</p>}
    </div>
  );
}
