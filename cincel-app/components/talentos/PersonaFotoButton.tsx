"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent } from "react";

import { photoErrorText } from "@/components/inicio/ProfilePhotoButton";
import { PHOTO_ACCEPT, PHOTO_MAX_BYTES, PHOTO_TYPES, reencodeToJpeg } from "@/components/inicio/reencode-photo";
import { setMyProfilePhoto } from "@/components/shell/photo-upload";
import { Button } from "@/components/ui/shadcn/button";
import { qk } from "@/lib/query/keys";
import type { PersonaPerfil } from "@/lib/types/talentos-v2";

/**
 * "Cambiar foto" on the worker profile (#1282): the camera button over the
 * photo. The picked image is re-encoded to a JPEG without metadata and sent to
 * `POST /api/staff/[id]/photo` (the person's own photo, or anyone's for
 * `canManagePeople`); the new URL goes straight into `qk.personas.perfil(id)`
 * and, for the viewer's own photo, into the shell's `me.profile`.
 */
export type PersonaFotoButtonProps = { staffId: string; hasPhoto: boolean; isSelf: boolean; className?: string };

async function uploadStaffPhoto(staffId: string, file: File): Promise<string> {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error("INVALID_TYPE");
  const jpeg = await reencodeToJpeg(file);
  if (jpeg.size > PHOTO_MAX_BYTES) throw new Error("TOO_LARGE");
  const body = new FormData();
  body.append("file", jpeg, "photo.jpg");
  const res = await fetch(`/api/staff/${encodeURIComponent(staffId)}/photo`, { method: "POST", body, credentials: "same-origin" });
  const payload = (await res.json().catch(() => null)) as { url?: unknown; error?: unknown } | null;
  if (!res.ok) throw new Error(typeof payload?.error === "string" && payload.error ? payload.error : "UNKNOWN");
  if (typeof payload?.url !== "string" || !payload.url) throw new Error("UNKNOWN");
  return payload.url;
}

export function PersonaFotoButton({ staffId, hasPhoto, isSelf, className }: PersonaFotoButtonProps) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [error, setError] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => uploadStaffPhoto(staffId, file),
    onSuccess: (url) => {
      qc.setQueryData<PersonaPerfil | null>(qk.personas.perfil(staffId), (current) => (current ? { ...current, photoUrl: url } : current));
      if (isSelf) setMyProfilePhoto(qc, url);
      void qc.invalidateQueries({ queryKey: ["personas", "overview"] });
    },
  });

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so picking the same file again fires `change`.
    event.target.value = "";
    if (!file) return;
    setError(null);
    upload.mutate(file, { onError: (err) => setError(photoErrorText(err instanceof Error ? err.message : "")) });
  }

  return (
    <div className={className}>
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label={hasPhoto ? "Cambiar foto" : "Subir foto"}
        aria-describedby={error ? errorId : undefined}
        disabled={upload.isPending}
        onClick={() => inputRef.current?.click()}
      >
        <Camera aria-hidden="true" />
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        aria-label="Elegir foto"
        data-testid="persona-photo-input"
        onChange={handleChange}
      />
      {error ? (
        <p id={errorId} role="alert" className="mt-1 max-w-48 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
