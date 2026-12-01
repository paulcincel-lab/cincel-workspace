// @vitest-environment node
import { describe, expect, it } from "vitest";

import { TimeOffAttachmentSchema, TimeOffRequestInputSchema } from "@/lib/vacations/time-off-inputs";

const TYPE = "11111111-1111-4111-8111-111111111111";
const BASE = { absenceTypeId: TYPE, from: "2099-12-14", to: "2099-12-18" };

describe("TimeOffRequestInputSchema", () => {
  it("defaults to whole days", () => {
    expect(TimeOffRequestInputSchema.parse(BASE).duration).toBe("dia");
  });
  it("rejects a range that ends before it starts", () => {
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, to: "2099-12-13" }).success).toBe(false);
  });
  it("needs one day and a half for a half day", () => {
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, duration: "medio_dia", half: "am" }).success).toBe(false);
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, to: BASE.from, duration: "medio_dia" }).success).toBe(false);
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, to: BASE.from, duration: "medio_dia", half: "pm" }).success).toBe(true);
  });
  it("needs one day and a valid from-to for hours", () => {
    const hours = { ...BASE, to: BASE.from, duration: "horas" as const };
    expect(TimeOffRequestInputSchema.safeParse(hours).success).toBe(false);
    expect(TimeOffRequestInputSchema.safeParse({ ...hours, fromTime: "11:00", toTime: "10:00" }).success).toBe(false);
    expect(TimeOffRequestInputSchema.safeParse({ ...hours, fromTime: "10:00", toTime: "11:30" }).success).toBe(true);
  });
  it("does not take times or a half on whole days", () => {
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, fromTime: "10:00", toTime: "11:00" }).success).toBe(false);
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, half: "am" }).success).toBe(false);
  });
  it("rejects unknown fields", () => {
    expect(TimeOffRequestInputSchema.safeParse({ ...BASE, staffId: TYPE }).success).toBe(false);
  });
});

describe("TimeOffAttachmentSchema", () => {
  const file = {
    googleFileId: "1AbCdEfGhIjK",
    fileName: "incapacidad.pdf",
    mimeType: "application/pdf",
    iconLink: null,
    thumbnailLink: null,
    webViewLink: "https://drive.google.com/file/d/1AbCdEfGhIjK/view",
    syncedAt: null,
  };
  it("takes a Google Drive file", () => {
    expect(TimeOffAttachmentSchema.safeParse(file).success).toBe(true);
  });
  it("rejects a link that is not on google.com over https", () => {
    expect(TimeOffAttachmentSchema.safeParse({ ...file, webViewLink: "https://evil.example/x" }).success).toBe(false);
    expect(TimeOffAttachmentSchema.safeParse({ ...file, webViewLink: "http://drive.google.com/x" }).success).toBe(false);
    expect(TimeOffAttachmentSchema.safeParse({ ...file, webViewLink: "https://google.com.evil.example/x" }).success).toBe(false);
  });
  it("rejects an id with odd characters", () => {
    expect(TimeOffAttachmentSchema.safeParse({ ...file, googleFileId: "../etc/passwd" }).success).toBe(false);
  });
});
