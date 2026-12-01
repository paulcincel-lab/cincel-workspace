/**
 * Input of the "Solicitar tiempo libre" request (#1192): the absence type, the
 * dates, how much of the day, the optional attachment and the comment. Plain
 * zod, client-safe; `requestVacationAction` parses it.
 */
import { z } from "zod";

import { HourMinuteSchema } from "@/lib/validation/redesign";

/** Longest time-off request in calendar days (maternidad and incapacidad run long). */
export const MAX_TIME_OFF_CALENDAR_DAYS = 120;

/** A Drive file picked or linked as the supporting document (stored as a `drive_files` row). */
export const TimeOffAttachmentSchema = z
  .object({
    googleFileId: z.string().trim().min(5).max(200).regex(/^[A-Za-z0-9_-]+$/),
    fileName: z.string().trim().max(300).nullable(),
    mimeType: z.string().max(200).nullable(),
    iconLink: z.string().max(2000).nullable(),
    thumbnailLink: z.string().max(2000).nullable(),
    webViewLink: z
      .string()
      .max(2000)
      .refine((url) => {
        try {
          const { protocol, hostname } = new URL(url);
          return protocol === "https:" && (hostname === "google.com" || hostname.endsWith(".google.com"));
        } catch {
          return false;
        }
      })
      .nullable(),
    sizeBytes: z.number().int().min(0).nullable().optional(),
    syncedAt: z.string().max(40).nullable(),
  })
  .strict();

export const TimeOffRequestInputSchema = z
  .object({
    absenceTypeId: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
    duration: z.enum(["dia", "medio_dia", "horas"]).default("dia"),
    half: z.enum(["am", "pm"]).optional(),
    fromTime: HourMinuteSchema.optional(),
    toTime: HourMinuteSchema.optional(),
    comment: z.string().max(1000).optional(),
    attachment: TimeOffAttachmentSchema.nullable().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.to < v.from) ctx.addIssue({ code: "custom", path: ["to"], message: "to < from" });
    if (v.duration === "dia") {
      if (v.half || v.fromTime || v.toTime) ctx.addIssue({ code: "custom", path: ["duration"], message: "dia" });
      return;
    }
    if (v.to !== v.from) ctx.addIssue({ code: "custom", path: ["to"], message: "one day" });
    if (v.duration === "medio_dia") {
      if (!v.half) ctx.addIssue({ code: "custom", path: ["half"], message: "half" });
      if (v.fromTime || v.toTime) ctx.addIssue({ code: "custom", path: ["fromTime"], message: "times" });
      return;
    }
    if (v.half) ctx.addIssue({ code: "custom", path: ["half"], message: "half" });
    if (!v.fromTime || !v.toTime || v.toTime <= v.fromTime) {
      ctx.addIssue({ code: "custom", path: ["toTime"], message: "hours" });
    }
  });

export type TimeOffRequestInput = z.input<typeof TimeOffRequestInputSchema>;
