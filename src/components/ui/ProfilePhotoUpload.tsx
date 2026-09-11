"use client";

import React, { useRef, useState } from "react";
import { Camera, Loader2, User } from "lucide-react";
import { isCloudinaryConfigured, uploadToCloudinary } from "@/lib/cloudinary";

type Props = {
  photoUrl?: string | null;
  name: string;
  onUploaded: (url: string) => void | Promise<void>;
  onError?: (message: string) => void;
  size?: "md" | "lg";
  className?: string;
};

export default function ProfilePhotoUpload({
  photoUrl,
  name,
  onUploaded,
  onError,
  size = "lg",
  className = "",
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const dim = size === "lg" ? "w-20 h-20 rounded-[28px] text-2xl" : "w-14 h-14 rounded-2xl text-lg";

  const handlePick = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onError?.("Please choose an image file.");
      return;
    }
    if (!isCloudinaryConfigured()) {
      onError?.("Cloudinary is not configured. Cannot upload photos.");
      return;
    }
    setUploading(true);
    try {
      const up = await uploadToCloudinary(file);
      await onUploaded(up.secureUrl);
    } catch (e) {
      onError?.(e instanceof Error ? e.message : "Photo upload failed.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        aria-label="Upload profile photo"
        className={`relative ${dim} overflow-hidden bg-indigo-600 text-white font-black uppercase shadow-2xl shadow-indigo-900/40 flex items-center justify-center disabled:opacity-70`}
      >
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt={name} className="h-full w-full object-cover" />
        ) : (
          <span>{initials || <User className="h-8 w-8" />}</span>
        )}
        {uploading && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/50">
            <Loader2 className="h-6 w-6 animate-spin text-white" />
          </span>
        )}
      </button>
      <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white shadow-md pointer-events-none">
        <Camera className="h-3.5 w-3.5" />
      </span>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handlePick(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}
