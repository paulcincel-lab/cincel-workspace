import type { AbsenceType } from "@/lib/types/vacations-v2";
import type { MyTimeOff } from "@/lib/vacations/time-off";

export const STAFF_ID = "00000000-0000-4000-8000-000000000001";

const TYPE_BASE = {
  paid: true,
  deductsVacation: false,
  requiresAttachment: false,
  allowsHalfDay: false,
  allowsHours: false,
  active: true,
  legacyKind: null,
} as const;

export const VACACIONES: AbsenceType = {
  ...TYPE_BASE,
  id: "00000000-0000-4000-8000-0000000000a1",
  key: "vacaciones",
  name: "Vacaciones",
  deductsVacation: true,
  allowsHalfDay: true,
  sortOrder: 1,
  legacyKind: "vacaciones",
};

export const PERMISO: AbsenceType = {
  ...TYPE_BASE,
  id: "00000000-0000-4000-8000-0000000000a2",
  key: "permiso_con_goce",
  name: "Permiso con goce",
  allowsHalfDay: true,
  allowsHours: true,
  sortOrder: 2,
};

export const INCAPACIDAD: AbsenceType = {
  ...TYPE_BASE,
  id: "00000000-0000-4000-8000-0000000000a3",
  key: "incapacidad_imss",
  name: "Incapacidad (IMSS)",
  requiresAttachment: true,
  sortOrder: 3,
};

/** A "Mi tiempo libre" payload; every value is a placeholder for the tests. */
export function timeOffFixture(patch: Partial<MyTimeOff> = {}): MyTimeOff {
  return {
    staffId: STAFF_ID,
    today: "2099-06-01",
    year: 2099,
    balance: { seniorityYears: 3, daysPerYear: 16, available: 10, taken: 4, pending: 2, expiring: { days: 3, on: "2099-09-30" } },
    permisos: { hoursTaken: 6, hoursPerDay: 8 },
    types: [VACACIONES, PERMISO, INCAPACIDAD],
    holidays: [{ id: "h1", date: "2099-12-16", name: "Día festivo", kind: "empresa", halfDay: false }],
    workDays: [1, 2, 3, 4, 5],
    hoursPerDay: 8,
    approval: { approver: "lider_directo", secondLevelAboveDays: 10, minNoticeDays: 0 },
    requests: [
      {
        id: "r-pend",
        from: "2099-12-14",
        to: "2099-12-15",
        absenceTypeId: VACACIONES.id,
        typeName: "Vacaciones",
        days: 2,
        duration: "dia",
        half: null,
        fromTime: null,
        toTime: null,
        status: "pendiente",
        comment: "",
        decisionNote: null,
        attachmentName: null,
        hasAttachment: false,
      },
      {
        id: "r-ok",
        from: "2099-07-06",
        to: "2099-07-06",
        absenceTypeId: PERMISO.id,
        typeName: "Permiso con goce",
        days: 0.5,
        duration: "medio_dia",
        half: "pm",
        fromTime: null,
        toTime: null,
        status: "aprobada",
        comment: "Cita",
        decisionNote: null,
        attachmentName: "cita.pdf",
        hasAttachment: true,
      },
    ],
    ...patch,
  };
}
