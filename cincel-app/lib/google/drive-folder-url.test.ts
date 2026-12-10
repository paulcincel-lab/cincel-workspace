import { describe, expect, it } from "vitest";

import { parseDriveFolderId } from "./drive-folder-url";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz_-123";

describe("parseDriveFolderId", () => {
  it("reads folder links, Shared Drive and /u/<n>/ links, open?id= links and bare ids", () => {
    expect(parseDriveFolderId(`https://drive.google.com/drive/folders/${ID}`)).toBe(ID);
    expect(parseDriveFolderId(`https://drive.google.com/drive/folders/${ID}?usp=sharing`)).toBe(ID);
    expect(parseDriveFolderId(`https://drive.google.com/drive/u/1/folders/${ID}`)).toBe(ID);
    expect(parseDriveFolderId(`https://drive.google.com/open?id=${ID}`)).toBe(ID);
    expect(parseDriveFolderId(`  ${ID}  `)).toBe(ID);
  });

  it("refuses empty text, other hosts, plain http and non-Drive ids", () => {
    expect(parseDriveFolderId("")).toBeNull();
    expect(parseDriveFolderId("carpeta del proyecto")).toBeNull();
    expect(parseDriveFolderId(`https://evil.example.com/drive/folders/${ID}`)).toBeNull();
    expect(parseDriveFolderId(`http://drive.google.com/drive/folders/${ID}`)).toBeNull();
    expect(parseDriveFolderId("https://drive.google.com/drive/my-drive")).toBeNull();
    expect(parseDriveFolderId("https://drive.google.com/drive/folders/a<b")).toBeNull();
  });
});
