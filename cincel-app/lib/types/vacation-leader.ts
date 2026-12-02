import { z } from "zod";

/** Direct lead of a person, used by the approver `lider_directo` (#1192). Plain types, client-safe. */
export type StaffLeader = { staffId: string; leaderId: string | null; leaderName: string | null };

export type DirectReport = { staffId: string; name: string };

export const setStaffLeaderInputSchema = z
  .object({
    staffId: z.string().uuid(),
    leaderId: z.string().uuid().nullable(),
  })
  .refine((v) => v.leaderId === null || v.leaderId !== v.staffId, {
    message: "Una persona no puede ser su propio líder.",
    path: ["leaderId"],
  });

export type SetStaffLeaderInput = z.infer<typeof setStaffLeaderInputSchema>;
