"use client";

import React from "react";
import { Paperclip, X } from "lucide-react";

type Props = {
  file: File | null;
  onChange: (file: File | null) => void;
  disabled?: boolean;
  /** When true, picker is disabled (e.g. voice already attached). */
  blockedByVoice?: boolean;
  className?: string;
};

export default function PdfAttachControl({
  file,
  onChange,
  disabled = false,
  blockedByVoice = false,
  className = "",
}: Props) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {file && (
        <div className="flex items-center gap-2 rounded-full border border-rose-100 bg-rose-50 pl-3 pr-1.5 py-1">
          <Paperclip className="h-3.5 w-3.5 text-rose-600" />
          <span className="max-w-[120px] truncate text-[10px] font-black uppercase tracking-widest text-rose-600">
            {file.name}
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Remove file"
            className="flex h-6 w-6 items-center justify-center rounded-full text-rose-400 hover:bg-rose-100 hover:text-rose-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <label
        className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all ${
          disabled || blockedByVoice
            ? "cursor-not-allowed bg-gray-200 text-gray-400"
            : "bg-rose-50 text-rose-600 hover:bg-rose-100 active:scale-95"
        }`}
        title={blockedByVoice ? "Remove voice to attach a file" : "Attach File"}
      >
        <Paperclip className="h-5 w-5" />
        <input
          type="file"
          accept="application/pdf,.pdf,image/*"
          className="hidden"
          disabled={disabled || blockedByVoice}
          onChange={(e) => {
            const next = e.target.files?.[0] ?? null;
            onChange(next);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
