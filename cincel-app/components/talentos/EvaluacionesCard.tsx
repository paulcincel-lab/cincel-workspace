"use client";

import { ClipboardCheck, Pencil, Plus } from "lucide-react";
import { useState } from "react";

import { FormSheet } from "@/components/patterns/FormSheet";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/shadcn/sheet";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { WidgetCard } from "@/components/widgets/WidgetCard";
import { todayIso } from "@/components/biblioteca/vacation-format";
import { createPerformanceReviewAction, deletePerformanceReviewAction, updatePerformanceReviewAction } from "@/lib/actions/talentos-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { formatReviewDate, formatReviewScore, parseReviewScore, sortReviews } from "@/lib/talentos-v2/reviews";
import type { PerformanceReview, PersonaReviewsData } from "@/lib/types/talentos-v2";
import { REVIEW_SCORE_MAX, REVIEW_SCORE_MIN } from "@/lib/types/talentos-v2";

/**
 * Evaluaciones (#1287, D16): the latest review (score chip, period, date,
 * feedback) and "Ver todas" in a sheet. `canWrite` (`canManagePeople` or the
 * person's leader) adds "Nueva evaluación" and edit; the form is a sheet. The
 * server hides the reviews from anyone without access, so an empty list for a
 * viewer who cannot write simply shows the empty state.
 */
export type EvaluacionesCardProps = {
  staffId: string;
  data: PersonaReviewsData;
  className?: string;
};

type Editing = { review: PerformanceReview | null } | null;

function ReviewBody({ review }: { review: PerformanceReview }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{formatReviewScore(review.score)} / {REVIEW_SCORE_MAX}</Badge>
        <span className="text-sm font-medium text-foreground">{review.periodLabel}</span>
        <span className="text-xs text-muted-foreground">{formatReviewDate(review.reviewedOn)}</span>
      </div>
      {review.feedback ? <p className="text-sm whitespace-pre-line text-foreground">{review.feedback}</p> : null}
      {review.reviewerName ? <p className="text-xs text-muted-foreground">Evaluó {review.reviewerName}</p> : null}
    </div>
  );
}

function ReviewForm({
  staffId,
  review,
  open,
  onClose,
}: {
  staffId: string;
  review: PerformanceReview | null;
  open: boolean;
  onClose(): void;
}) {
  const [period, setPeriod] = useState(review?.periodLabel ?? "");
  const [date, setDate] = useState(review?.reviewedOn ?? todayIso());
  const [score, setScore] = useState(review ? formatReviewScore(review.score) : "");
  const [feedback, setFeedback] = useState(review?.feedback ?? "");
  const [error, setError] = useState<string | null>(null);

  const invalidate = [qk.personas.reviews(staffId)] as const;
  const create = useActionMutation(createPerformanceReviewAction, { invalidate, successToast: "Evaluación guardada", onFormError: setError });
  const update = useActionMutation(updatePerformanceReviewAction, { invalidate, successToast: "Evaluación actualizada", onFormError: setError });
  const remove = useActionMutation(deletePerformanceReviewAction, { invalidate, successToast: "Evaluación eliminada", onFormError: setError });
  const pending = create.isPending || update.isPending || remove.isPending;

  async function submit() {
    setError(null);
    const parsedScore = parseReviewScore(score);
    if (!period.trim()) return setError("Escribe el periodo evaluado.");
    if (!date) return setError("Elige la fecha de la evaluación.");
    if (parsedScore === null) return setError(`La calificación va de ${REVIEW_SCORE_MIN} a ${REVIEW_SCORE_MAX}.`);
    const fields = { periodLabel: period.trim(), reviewedOn: date, score: parsedScore, feedback: feedback.trim() || null };
    try {
      if (review) await update.mutateAsync({ id: review.id, patch: fields });
      else await create.mutateAsync({ staffId, ...fields });
    } catch {
      return; // The error shows in the sheet (onFormError).
    }
    onClose();
  }

  async function discard() {
    if (!review) return;
    setError(null);
    try {
      await remove.mutateAsync({ id: review.id });
    } catch {
      return;
    }
    onClose();
  }

  return (
    <FormSheet
      title={review ? "Editar evaluación" : "Nueva evaluación"}
      description="Periodo, fecha, calificación y retroalimentación."
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      onSubmit={submit}
      submitLabel="Guardar"
      pending={pending}
      error={error}
    >
      <div className="flex flex-col gap-4">
        <FormField className="flex flex-col gap-1.5">
          <Label>Periodo</Label>
          <Input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2026 · 2.º semestre" maxLength={80} />
        </FormField>
        <div className="grid grid-cols-2 gap-4">
          <FormField className="flex flex-col gap-1.5">
            <Label>Fecha</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField className="flex flex-col gap-1.5">
            <Label>{`Calificación (${REVIEW_SCORE_MIN} a ${REVIEW_SCORE_MAX})`}</Label>
            <Input inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} placeholder="4.5" />
          </FormField>
        </div>
        <FormField className="flex flex-col gap-1.5">
          <Label>Retroalimentación</Label>
          <Textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={6} maxLength={2000} />
        </FormField>
        {review ? (
          <div>
            <Button type="button" variant="destructive" onClick={discard} disabled={pending}>
              Eliminar evaluación
            </Button>
          </div>
        ) : null}
      </div>
    </FormSheet>
  );
}

export function EvaluacionesCard({ staffId, data, className }: EvaluacionesCardProps) {
  const [editing, setEditing] = useState<Editing>(null);
  const [listOpen, setListOpen] = useState(false);
  const reviews = sortReviews(data.reviews);
  const latest = reviews[0] ?? null;

  return (
    <div className={className}>
      <WidgetCard
        title="Evaluaciones"
        icon={ClipboardCheck}
        actions={
          data.canWrite ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ review: null })}>
              <Plus aria-hidden="true" />
              Nueva evaluación
            </Button>
          ) : undefined
        }
        emptyState={{ title: "Sin evaluaciones", description: "Aún no hay evaluaciones de desempeño." }}
      >
        {latest ? (
          <div className="flex flex-col gap-3">
            <ReviewBody review={latest} />
            {reviews.length > 1 ? (
              <div>
                <Button type="button" variant="link" size="sm" onClick={() => setListOpen(true)}>
                  {`Ver todas (${reviews.length})`}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </WidgetCard>

      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="right" className="w-full sm:max-w-[560px]">
          <SheetHeader>
            <SheetTitle>Evaluaciones</SheetTitle>
            <SheetDescription>Todas las evaluaciones de desempeño, de la más reciente a la más antigua.</SheetDescription>
          </SheetHeader>
          <ul className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
            {reviews.map((review) => (
              <li key={review.id} className="flex items-start justify-between gap-3 border-b border-border pb-4 last:border-b-0">
                <ReviewBody review={review} />
                {data.canWrite ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Editar evaluación ${review.periodLabel}`}
                    onClick={() => setEditing({ review })}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>

      {editing ? (
        <ReviewForm key={editing.review?.id ?? "new"} staffId={staffId} review={editing.review} open onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}
