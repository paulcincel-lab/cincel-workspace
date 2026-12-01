"use client";

import { Upload, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from "react";

import { Button } from "@/components/ui/shadcn/button";
import { Progress } from "@/components/ui/shadcn/progress";
import { cn } from "@/lib/utils";

export type DropzoneRejection = { file: File; message: string };

export type DropzoneProps = {
  /** MIME types or extensions, as in `<input accept>`. */
  accept: string[];
  maxBytes: number;
  multiple?: boolean;
  /** The files already chosen. With it the zone is controlled: it shows them and `onFiles` gets the next full list. */
  value?: File[];
  /** Without `value`: the accepted files of each pick, drop or paste. With `value`: the next full list. */
  onFiles: (files: File[]) => void;
  /** An error message to show (limit or type). */
  error?: string | null;
  /** 0 to 100 while uploading; null when idle. */
  progress?: number | null;
  disabled?: boolean;
  className?: string;
  /** Most files `value` may hold; the zone hides when it is full. */
  maxFiles?: number;
  /** Replaces the built-in type and size check. Returns the message for a file that cannot go, or null. */
  validate?: (file: File) => string | null;
  /** Gets the rejected files. When given, the caller shows them and the zone shows only `error`. */
  onReject?: (rejections: DropzoneRejection[]) => void;
  /** Message when `maxFiles` is exceeded. */
  tooManyMessage?: string;
  /** Listen for pasted files anywhere in the page (on by default). */
  paste?: boolean;
  /** Text of the choose button (default "Elegir archivos"). */
  buttonLabel?: string;
  /** Helper text inside the zone. */
  hint?: string;
  /** Accessible name of the file input. */
  inputLabel?: string;
  testId?: string;
};

const NO_FILES: File[] = [];

function extensionOf(name: string): string | null {
  const dot = name.lastIndexOf(".");
  return dot <= 0 || dot === name.length - 1 ? null : name.slice(dot).toLowerCase();
}

/** True when the file matches one entry of an `<input accept>` style list. */
export function matchesAccept(file: { name: string; type: string }, accept: readonly string[]): boolean {
  if (accept.length === 0) return true;
  const type = file.type.toLowerCase();
  const ext = extensionOf(file.name);
  return accept.some((raw) => {
    const entry = raw.trim().toLowerCase();
    if (!entry) return false;
    if (entry.startsWith(".")) return ext === entry;
    if (entry.endsWith("/*")) return type.startsWith(entry.slice(0, -1));
    return type === entry;
  });
}

function formatLimit(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function Preview({ file, url }: { file: File; url: string | null }) {
  if (url && file.type.startsWith("image/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={file.name || "Imagen adjunta"} className="size-20 rounded-md border border-border object-cover" />
    );
  }
  return (
    <span className="flex h-10 max-w-48 items-center truncate rounded-md border border-border px-2 text-sm">
      {file.name}
    </span>
  );
}

/**
 * Click, keyboard, drag-and-drop and paste file picker shared by Soporte attachments and the portal uploader,
 * with an accept list, a size limit, drag-over and error states, a preview with Cambiar/Quitar and progress.
 */
export function Dropzone({
  accept,
  maxBytes,
  multiple = false,
  value,
  onFiles,
  error = null,
  progress = null,
  disabled = false,
  className,
  maxFiles,
  validate,
  onReject,
  tooManyMessage,
  paste = true,
  buttonLabel = "Elegir archivos",
  hint,
  inputLabel,
  testId,
}: DropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [rejections, setRejections] = useState<string[]>([]);

  const controlled = value !== undefined;
  const current = useMemo(() => value ?? [], [value]);
  const limit = maxFiles ?? (multiple ? Infinity : 1);
  const replaces = limit === 1;
  const kept = replaces ? NO_FILES : current;
  const full = controlled && !replaces && current.length >= limit;

  const check = useCallback(
    (file: File): string | null => {
      if (validate) return validate(file);
      if (!matchesAccept(file, accept)) return "Tipo de archivo no permitido.";
      if (file.size > maxBytes) return `El archivo supera ${formatLimit(maxBytes)}.`;
      return null;
    },
    [validate, accept, maxBytes],
  );

  const add = useCallback(
    (incoming: File[]) => {
      if (disabled || incoming.length === 0) return;
      const accepted: File[] = [];
      const rejected: DropzoneRejection[] = [];
      const messages: string[] = [];
      for (const file of incoming) {
        const problem = check(file);
        if (problem) {
          rejected.push({ file, message: problem });
          messages.push(`${file.name || "Archivo"}: ${problem}`);
        } else if (kept.length + accepted.length >= limit) {
          const tooMany = tooManyMessage ?? `Puedes elegir hasta ${limit} archivos.`;
          if (!messages.includes(tooMany)) messages.push(tooMany);
        } else {
          accepted.push(file);
        }
      }
      if (onReject) onReject(rejected);
      setRejections(onReject ? [] : messages);
      if (accepted.length === 0) return;
      onFiles(controlled ? [...kept, ...accepted] : accepted);
    },
    [disabled, check, kept, limit, tooManyMessage, onReject, onFiles, controlled],
  );

  useEffect(() => {
    if (disabled || !paste) return;
    function onPaste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? []).filter((file) => matchesAccept(file, accept));
      if (files.length === 0) return;
      event.preventDefault();
      add(files);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [add, accept, disabled, paste]);

  const urls = useMemo(
    () => current.map((file) => (file.type.startsWith("image/") && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null)),
    [current],
  );
  useEffect(
    () => () => urls.forEach((url) => url && typeof URL.revokeObjectURL === "function" && URL.revokeObjectURL(url)),
    [urls],
  );

  function open() {
    if (!disabled) inputRef.current?.click();
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (disabled) return;
    event.preventDefault();
    setDragging(true);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    add(Array.from(event.dataTransfer?.files ?? []));
  }

  const shownErrors = [...(error ? [error] : []), ...rejections];
  const uploading = progress !== null;
  const single = replaces && current.length === 1;

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept.join(",")}
        multiple={multiple}
        disabled={disabled}
        aria-label={inputLabel ?? buttonLabel}
        className="sr-only"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          add(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      {full || single ? null : (
        <div
          data-testid={testId}
          data-dragging={dragging ? "true" : undefined}
          data-invalid={shownErrors.length > 0 ? "true" : undefined}
          role="group"
          aria-label={inputLabel ?? buttonLabel}
          onClick={open}
          onDragOver={onDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground transition-colors motion-reduce:transition-none",
            "data-[dragging=true]:border-ring data-[dragging=true]:bg-muted data-[invalid=true]:border-destructive",
            disabled && "cursor-not-allowed opacity-50",
          )}
        >
          <Upload aria-hidden="true" className="size-5" />
          {hint ? <p>{hint}</p> : <p>Arrastra o pega tus archivos aquí, o elígelos desde tu dispositivo.</p>}
          <Button type="button" variant="outline" size="sm" disabled={disabled} className="min-h-11 sm:min-h-0">
            {buttonLabel}
          </Button>
        </div>
      )}

      {uploading ? <Progress value={progress} aria-label="Progreso de la subida" /> : null}

      {shownErrors.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-0.5 text-sm text-destructive">
          {shownErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}

      {current.length > 0 ? (
        <ul aria-label="Archivos elegidos" className="flex flex-wrap items-center gap-2">
          {current.map((file, index) => (
            <li key={`${file.name}-${file.size}-${file.lastModified}-${index}`} className="relative flex items-center gap-2">
              <Preview file={file} url={urls[index]} />
              {single ? (
                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={open}>
                  Cambiar
                </Button>
              ) : null}
              <Button
                type="button"
                variant={single ? "ghost" : "secondary"}
                size={single ? "sm" : "icon-xs"}
                disabled={disabled}
                aria-label={`Quitar ${file.name || "archivo"}`}
                className={single ? undefined : "absolute -right-1.5 -top-1.5"}
                onClick={() => {
                  setRejections([]);
                  onFiles(current.filter((_, i) => i !== index));
                }}
              >
                {single ? "Quitar" : <X aria-hidden="true" />}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
