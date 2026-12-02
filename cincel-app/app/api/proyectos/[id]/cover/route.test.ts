import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireCapabilityUserMock, loadThumbMock, capabilitiesMock, loadPhotoMock } = vi.hoisted(() => ({
  loadPhotoMock: vi.fn(),
  requireCapabilityUserMock: vi.fn(),
  loadThumbMock: vi.fn(),
  capabilitiesMock: vi.fn(),
}));

vi.mock("@/lib/auth/permissions", () => ({ resolveProjectsCapabilities: capabilitiesMock }));

vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: requireCapabilityUserMock }));
vi.mock("@/lib/proyectos-v2/cover-app", () => ({ loadProjectCoverThumb: loadThumbMock, loadProjectPhotoThumb: loadPhotoMock }));

import { NextRequest } from "next/server";
import { GET } from "./route";

const PID = "6f1c2c1e-3a4b-4c5d-8e9f-0a1b2c3d4e5f";
const thumb = { bytes: new Uint8Array([1, 2, 3]), contentType: "image/webp", etag: '"t1"' };

function req(query = "?w=128&v=1", headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://x/api/proyectos/${PID}/cover${query}`, { headers });
}
const ctx = () => ({ params: Promise.resolve({ id: PID }) });

beforeEach(() => {
  requireCapabilityUserMock.mockReset();
  loadThumbMock.mockReset();
  loadPhotoMock.mockReset();
  requireCapabilityUserMock.mockResolvedValue({
    member: { id: "staff-1", role: "Administrador" },
    email: "ana@cincel.mx",
    access: "Administrador",
  });
  loadThumbMock.mockResolvedValue(thumb);
  capabilitiesMock.mockReset();
  capabilitiesMock.mockReturnValue({ canViewProjects: true });
});

describe("GET /api/proyectos/[id]/cover", () => {
  it("answers 401 without a staff session", async () => {
    requireCapabilityUserMock.mockRejectedValue(new Error("no session"));
    expect((await GET(req(), ctx())).status).toBe(401);
    expect(loadThumbMock).not.toHaveBeenCalled();
  });

  it("answers 404 to a person who cannot view projects", async () => {
    capabilitiesMock.mockReturnValue({ canViewProjects: false });
    const res = await GET(req(), ctx());
    expect(res.status).toBe(404);
    expect(loadThumbMock).not.toHaveBeenCalled();
  });

  it("answers 400 for a width outside 128, 256 and 640", async () => {
    expect((await GET(req("?w=300"), ctx())).status).toBe(400);
  });

  it("serves the thumbnail with ETag and immutable caching", async () => {
    const res = await GET(req("?w=640&v=9"), ctx());
    expect(res.status).toBe(200);
    expect(loadThumbMock).toHaveBeenCalledWith(PID, 640);
    expect(res.headers.get("ETag")).toBe('"t1"');
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });

  it("answers 304 on a matching If-None-Match", async () => {
    const res = await GET(req("?w=128&v=1", { "if-none-match": '"t1"' }), ctx());
    expect(res.status).toBe(304);
  });

  it("answers 404 when there is no cover and no photo", async () => {
    loadThumbMock.mockResolvedValue(null);
    expect((await GET(req(), ctx())).status).toBe(404);
  });

  it("serves the requested photo of the project, not the cover", async () => {
    loadPhotoMock.mockResolvedValue(thumb);
    const res = await GET(req("?w=256&photo=abc&v=1"), ctx());
    expect(res.status).toBe(200);
    expect(loadPhotoMock).toHaveBeenCalledWith(PID, "abc", 256);
    expect(loadThumbMock).not.toHaveBeenCalled();
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });

  it("answers 404 for a photo that belongs to another project", async () => {
    loadPhotoMock.mockResolvedValue(null);
    expect((await GET(req("?w=256&photo=other&v=1"), ctx())).status).toBe(404);
    expect(loadThumbMock).not.toHaveBeenCalled();
  });

  it("serves the cover when there is no photo param", async () => {
    await GET(req("?w=256&v=1"), ctx());
    expect(loadThumbMock).toHaveBeenCalledWith(PID, 256);
    expect(loadPhotoMock).not.toHaveBeenCalled();
  });

  it("answers 502 when Drive or the resize fails", async () => {
    loadThumbMock.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await GET(req(), ctx())).status).toBe(502);
  });
});
