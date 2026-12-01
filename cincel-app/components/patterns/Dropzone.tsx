/**
 * Proyectos v2 contract stub (#1197; #1202 owns the body): the click,
 * keyboard, drag-and-drop and paste file picker that `AttachmentPicker` and
 * the portal uploader share, with accept list, size limit, preview with
 * Cambiar/Quitar and upload progress. Renders nothing for now.
 */
export type DropzoneProps = {
  /** MIME types or extensions, as in `<input accept>`. */
  accept: string[];
  maxBytes: number;
  multiple?: boolean;
  value?: File[];
  onFiles: (files: File[]) => void;
  /** An error message to show (limit or type). */
  error?: string | null;
  /** 0 to 100 while uploading; null when idle. */
  progress?: number | null;
  disabled?: boolean;
  className?: string;
};

export function Dropzone(props: DropzoneProps) {
  void props;
  return null;
}
