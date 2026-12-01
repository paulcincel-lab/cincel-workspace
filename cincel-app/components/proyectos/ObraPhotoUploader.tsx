"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Dropzone } from "@/components/patterns/Dropzone";
import { OBRA_PHOTO_ACCEPT, OBRA_PHOTO_MAX_BYTES, obraPhotoFileError } from "@/lib/proyectos-v2/obra-photos-rules";
import { useUploadObraPhotoMutation } from "@/lib/proyectos-v2/obra-photos-mutations";

/**
 * The Fotos de obra dropzone (#1214): JPG, PNG or HEIC up to 10 MB, several at
 * once, uploaded one after another. Used by the PhotoCarousel empty state and
 * by Archivos › Fotos de obra; the gallery, the carousel and the list refresh
 * as each photo lands.
 */
export function ObraPhotoUploader({ projectId, className }: { projectId: string; className?: string }) {
  const upload = useUploadObraPhotoMutation(projectId);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFiles(files: File[]) {
    const rejected = files.map((file) => obraPhotoFileError(file)).find((problem) => problem !== null) ?? null;
    const accepted = files.filter((file) => obraPhotoFileError(file) === null);
    setError(rejected);
    if (accepted.length === 0) return;

    let done = 0;
    let failed = 0;
    setProgress(0);
    for (const file of accepted) {
      try {
        await upload.mutateAsync(file);
      } catch {
        // `useActionMutation` already showed the reason.
        failed += 1;
      }
      done += 1;
      setProgress(Math.round((done / accepted.length) * 100));
    }
    setProgress(null);
    if (failed === 0) toast.success(accepted.length === 1 ? "Foto subida" : `${accepted.length} fotos subidas`);
  }

  return (
    <Dropzone
      accept={[...OBRA_PHOTO_ACCEPT]}
      maxBytes={OBRA_PHOTO_MAX_BYTES}
      multiple
      onFiles={(files) => void onFiles(files)}
      error={error}
      progress={progress}
      disabled={progress !== null}
      className={className}
    />
  );
}
