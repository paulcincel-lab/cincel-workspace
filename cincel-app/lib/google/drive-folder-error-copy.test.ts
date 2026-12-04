import { describe, expect, it } from "vitest";

import {
  DRIVE_FOLDER_ERROR_GENERIC,
  DRIVE_FOLDER_ERROR_NOT_CONFIGURED,
  driveFolderErrorText,
} from "./drive-folder-error-copy";

describe("driveFolderErrorText", () => {
  it("returns null when there is no error", () => {
    expect(driveFolderErrorText(null)).toBeNull();
    expect(driveFolderErrorText("  ")).toBeNull();
  });

  it("never shows an environment variable name", () => {
    const text = driveFolderErrorText("GOOGLE_SHARED_DRIVE_ID no está configurado");
    expect(text).toBe(DRIVE_FOLDER_ERROR_NOT_CONFIGURED);
    expect(text).not.toMatch(/GOOGLE_/);
  });

  it("maps the not configured and disabled errors", () => {
    expect(driveFolderErrorText("Drive no está configurado (GOOGLE_SA_CLIENT_EMAIL / GOOGLE_SA_PRIVATE_KEY)")).toBe(
      DRIVE_FOLDER_ERROR_NOT_CONFIGURED,
    );
    expect(driveFolderErrorText("Drive está desactivado (GOOGLE_FAKE=1)")).toBe(DRIVE_FOLDER_ERROR_NOT_CONFIGURED);
  });

  it("hides a raw Google failure", () => {
    expect(driveFolderErrorText("Drive 403: insufficientFilePermissions")).toBe(DRIVE_FOLDER_ERROR_GENERIC);
  });
});
