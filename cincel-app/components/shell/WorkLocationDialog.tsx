"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/shadcn/dialog";
import {
  draftToChoice,
  initialDraft,
  siteToVerify,
  type LocationDraft,
} from "@/lib/time-tracking/work-location-draft";
import {
  needsBrowserCheck,
  readRememberedChoice,
  verifyBrowserLocation,
  writeRememberedChoice,
} from "@/lib/time-tracking/work-location-client";
import type { WorkLocationChoice, WorkLocationPickerData } from "@/lib/types/work-location";

import { WorkLocationPicker } from "./WorkLocationPicker";

/**
 * Hook of the picker's state for a dialog or the login prompt: the draft, the
 * remember switch and `confirm`, which runs the optional browser check and
 * remembers the answer. Only the check result leaves the browser.
 */
export function useLocationAnswer(data: WorkLocationPickerData | undefined, start: WorkLocationChoice | null | "remembered") {
  const [draft, setDraft] = useState<LocationDraft | null>(null);
  const [remember, setRemember] = useState(() => start === "remembered" && readRememberedChoice() !== null);
  const [checking, setChecking] = useState(false);

  // The first render with data seeds the draft; after that the person's edits win.
  const current: LocationDraft | null =
    draft ?? (data ? initialDraft(data, start === "remembered" ? readRememberedChoice() : start) : null);
  const choice = data && current ? draftToChoice(current, data) : null;

  async function confirm(): Promise<WorkLocationChoice | null> {
    if (!data || !choice) return null;
    setChecking(true);
    try {
      const verification = needsBrowserCheck(choice.kind, data.verifyEnabled)
        ? await verifyBrowserLocation(siteToVerify(choice, data))
        : "sin_verificar";
      if (start === "remembered") writeRememberedChoice(remember ? choice : null);
      return { ...choice, verification };
    } finally {
      setChecking(false);
    }
  }

  return { draft: current, setDraft, remember, setRemember, choice, checking, confirm };
}

export type WorkLocationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  data: WorkLocationPickerData | undefined;
  /** "remembered": pre-select the remembered answer and offer "Recordar mi elección"; or a choice to start from (corrections). */
  start: WorkLocationChoice | null | "remembered";
  pending?: boolean;
  error?: string | null;
  onConfirm: (choice: WorkLocationChoice) => void | Promise<void>;
};

function Form({ data, start, pending, error, confirmLabel, onConfirm, onCancel }: Omit<WorkLocationDialogProps, "open" | "onOpenChange" | "title" | "description"> & { onCancel: () => void }) {
  const answer = useLocationAnswer(data, start);
  const busy = Boolean(pending) || answer.checking;

  return (
    <>
      <div className="flex flex-col gap-3 px-4 py-2">
        {data && answer.draft ? (
          <WorkLocationPicker
            data={data}
            draft={answer.draft}
            onDraftChange={answer.setDraft}
            remember={start === "remembered" ? { checked: answer.remember, onCheckedChange: answer.setRemember } : undefined}
            disabled={busy}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Cargando ubicaciones…</p>
        )}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter className="m-0 mt-2 flex-row justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={busy || !answer.choice}
          aria-busy={busy || undefined}
          onClick={async () => {
            const choice = await answer.confirm();
            if (choice) await onConfirm(choice);
          }}
        >
          {busy ? <LoaderCircleIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

/** The picker in a dialog: "Registrar entrada" from the sidebar, "Cambiar ubicación" and the Mi espacio corrections. */
export function WorkLocationDialog(props: WorkLocationDialogProps) {
  const { open, onOpenChange, title, description, ...rest } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-0 p-0 sm:max-w-[420px] motion-reduce:animate-none">
        <DialogHeader className="p-4 pb-2">
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {open ? <Form {...rest} onCancel={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
