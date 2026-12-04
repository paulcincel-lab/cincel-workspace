"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Dropzone } from "@/components/patterns/Dropzone";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import {
  OBRA_PHOTO_ACCEPT,
  OBRA_PHOTO_MAX_BYTES,
  obraPhotoErrorText,
  obraPhotoFileError,
} from "@/lib/proyectos-v2/obra-photos-rules";
import { useUploadObraPhotoMutation } from "@/lib/proyectos-v2/obra-photos-mutations";

/**
 * The Fotos de obra dropzone (#1214): JPG, PNG or HEIC up to 10 MB, several at
 * once, uploaded one after another. Used by the PhotoCarousel empty state and
 * by Archivos › Fotos de obra; the gallery, the carousel and the list refresh
 * as each photo lands. A photo that fails stays in the list with the reason
 * and a "Reintentar" button (#1233).
 */
export function ObraPhotoUploader({ projectId, className }: { projectId: string; className?: string }) {
  const upload = useUploadObraPhotoMutation(projectId);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ files: File[]; reason: string } | null>(null);

  async function onFiles(files: File[]) {
    const rejected = files.map((file) => obraPhotoFileError(file)).find((problem) => problem !== null) ?? null;
    const accepted = files.filter((file) => obraPhotoFileError(file) === null);
    setError(rejected);
    if (accepted.length === 0) return;

    const kept: File[] = [];
    let reason = "";
    let done = 0;
    setFailed(null);
    setProgress(0);
    for (const file of accepted) {
      try {
        await upload.mutateAsync(file);
      } catch (err) {
        kept.push(file);
        reason = obraPhotoErrorText(err);
      }
      done += 1;
      setProgress(Math.round((done / accepted.length) * 100));
    }
    setProgress(null);
    if (kept.length > 0) setFailed({ files: kept, reason });
    const uploaded = accepted.length - kept.length;
    if (uploaded > 0) toast.success(uploaded === 1 ? "Foto subida" : `${uploaded} fotos subidas`);
  }

  return (
    <div className="flex flex-col gap-2">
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
      {failed ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            <p>
              {failed.files.length === 1
                ? `No se subió ${failed.files[0].name}. ${failed.reason}`
                : `No se subieron ${failed.files.length} fotos. ${failed.reason}`}
            </p>
            <Button type="button" variant="outline" size="sm" disabled={progress !== null} onClick={() => void onFiles(failed.files)}>
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
