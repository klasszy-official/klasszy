/**
 * Direct uploads to Cloudinary (unsigned preset). Files are not stored in Firebase Storage.
 *
 * Env (Next.js public):
 * - NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
 * - NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET  (unsigned upload preset in Cloudinary dashboard)
 */

export type AttachmentType = "image" | "pdf" | "audio";

export type CloudinaryUploadResult = {
  secureUrl: string;
  resourceType: string;
  bytes: number;
  originalFilename?: string;
};

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME &&
    process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
  );
}

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function isAudioFile(file: File): boolean {
  if (file.type.startsWith("audio/")) return true;
  const name = file.name.toLowerCase();
  return (
    name.endsWith(".webm") ||
    name.endsWith(".m4a") ||
    name.endsWith(".mp4") ||
    name.endsWith(".ogg") ||
    name.endsWith(".mp3") ||
    name.endsWith(".wav")
  );
}

export async function uploadToCloudinary(file: File): Promise<CloudinaryUploadResult> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !preset) {
    throw new Error(
      "Cloudinary is not configured. Set NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET."
    );
  }

  const body = new FormData();
  body.append("file", file);
  body.append("upload_preset", preset);

  // Cloudinary treats audio as video (no /audio/upload endpoint).
  // PDFs go to raw; everything else image.
  const resourceEndpoint = isPdfFile(file) ? "raw" : isAudioFile(file) ? "video" : "image";

  let res: Response;
  try {
    res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/${resourceEndpoint}/upload`,
      {
        method: "POST",
        body,
      }
    );
  } catch {
    throw new Error(
      "Could not reach Cloudinary. Check your network, or confirm the unsigned upload preset allows video/audio uploads."
    );
  }

  const json = (await res.json()) as {
    secure_url?: string;
    resource_type?: string;
    bytes?: number;
    original_filename?: string;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(json.error?.message || res.statusText || "Upload failed");
  }

  if (!json.secure_url) {
    throw new Error("Upload response missing URL");
  }

  return {
    secureUrl: json.secure_url,
    resourceType: json.resource_type || resourceEndpoint,
    bytes: json.bytes ?? file.size,
    originalFilename: json.original_filename,
  };
}

/** Guess attachment type for Firestore from MIME / Cloudinary resource type */
export function attachmentTypeFromFile(file: File): AttachmentType {
  if (isPdfFile(file)) return "pdf";
  if (isAudioFile(file)) return "audio";
  return "image";
}

/** For timetable/exam uploads that only allow image or PDF */
export function imageOrPdfTypeFromFile(file: File): "image" | "pdf" {
  return isPdfFile(file) ? "pdf" : "image";
}

export function attachmentTypeFromUrl(url: string, resourceType?: string): AttachmentType {
  if (resourceType === "audio" || resourceType === "video") return "audio";
  if (resourceType === "image") return "image";
  if (resourceType === "raw" || /\.pdf($|\?)/i.test(url)) return "pdf";
  if (/\.(webm|m4a|mp3|ogg|wav|mp4)($|\?)/i.test(url) || /\/video\/upload\//i.test(url) || /\/audio\/upload\//i.test(url)) {
    return "audio";
  }
  return "image";
}

export function formatAudioDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}
