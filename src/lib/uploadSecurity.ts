export type UploadValidationResult =
  | { ok: true; ext: string }
  | { ok: false; reason: "invalid_type" | "too_large" };

const AVATAR_MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

const DOCUMENT_MIME_TO_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  ...AVATAR_MIME_TO_EXT,
};

const AVATAR_ALLOWED_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp"]);
const DOCUMENT_ALLOWED_EXTS = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp"]);

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export interface UploadFileLike {
  name: string;
  type: string;
  size: number;
}

function extractExtension(fileName: string): string {
  const clean = fileName.trim().toLowerCase();
  const idx = clean.lastIndexOf(".");
  return idx >= 0 ? clean.slice(idx + 1) : "";
}

export function validateAvatarUpload(file: UploadFileLike): UploadValidationResult {
  if (file.size > MAX_AVATAR_BYTES || file.size <= 0) {
    return { ok: false, reason: "too_large" };
  }

  const mime = (file.type || "").toLowerCase().trim();
  const rawExt = extractExtension(file.name);

  if (mime === "image/svg+xml" || rawExt === "svg" || rawExt === "html" || rawExt === "htm") {
    return { ok: false, reason: "invalid_type" };
  }

  if (mime) {
    const canonical = AVATAR_MIME_TO_EXT[mime];
    if (!canonical) {
      return { ok: false, reason: "invalid_type" };
    }
    return { ok: true, ext: canonical };
  }

  if (AVATAR_ALLOWED_EXTS.has(rawExt)) {
    return { ok: true, ext: rawExt === "jpeg" ? "jpg" : rawExt };
  }

  return { ok: false, reason: "invalid_type" };
}

export function validateDocumentUpload(file: UploadFileLike): UploadValidationResult {
  if (file.size > MAX_DOCUMENT_BYTES || file.size <= 0) {
    return { ok: false, reason: "too_large" };
  }

  const mime = (file.type || "").toLowerCase().trim();
  const rawExt = extractExtension(file.name);

  if (mime === "image/svg+xml" || rawExt === "svg" || rawExt === "html" || rawExt === "htm") {
    return { ok: false, reason: "invalid_type" };
  }

  if (mime) {
    const canonical = DOCUMENT_MIME_TO_EXT[mime];
    if (!canonical) {
      return { ok: false, reason: "invalid_type" };
    }
    return { ok: true, ext: canonical };
  }

  if (DOCUMENT_ALLOWED_EXTS.has(rawExt)) {
    return { ok: true, ext: rawExt === "jpeg" ? "jpg" : rawExt };
  }

  return { ok: false, reason: "invalid_type" };
}
