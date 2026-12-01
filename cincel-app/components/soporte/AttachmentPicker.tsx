"use client";

import { Dropzone } from "@/components/patterns/Dropzone";
import {
  ATTACHMENT_ERRORS,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_COUNT,
  ATTACHMENT_MIME_TYPES,
  attachmentFileError,
} from "@/lib/soporte/attachments-rules";

export type AttachmentPickerProps = {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
};

const ACCEPT = [...ATTACHMENT_MIME_TYPES];

/** Paste, drop or pick up to 3 images (5 MB, png/jpeg/webp), with thumbnails and remove. */
export function AttachmentPicker({ files, onChange, disabled = false }: AttachmentPickerProps) {
  return (
    <Dropzone
      accept={ACCEPT}
      maxBytes={ATTACHMENT_MAX_BYTES}
      maxFiles={ATTACHMENT_MAX_COUNT}
      multiple
      value={files}
      onFiles={onChange}
      validate={attachmentFileError}
      tooManyMessage={ATTACHMENT_ERRORS.tooMany}
      disabled={disabled}
      buttonLabel="Adjuntar imagen"
      hint={`Pega, arrastra o elige hasta ${ATTACHMENT_MAX_COUNT} imágenes (png, jpeg o webp, 5 MB cada una).`}
    />
  );
}
