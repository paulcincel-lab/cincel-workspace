import type { PersonaPerfil } from "@/lib/types/talentos-v2";

export const PERFIL_ID = "00000000-0000-4000-8000-000000001282";

/** A worker profile; `overrides` replace whole top-level fields. */
export function perfilFixture(overrides: Partial<PersonaPerfil> = {}): PersonaPerfil {
  return {
    id: PERFIL_ID,
    name: "Alejandro Torres",
    photoUrl: null,
    puesto: "Arquitecto",
    area: "Construcción",
    email: "alejandro@cincel.mx",
    phone: "+52 55 4876 2210",
    birthday: "03-14",
    private: {
      address: "Av. Tamaulipas 204, Condesa, CDMX",
      emergencyContact: { name: "Mariana López", relation: "Pareja", phone: "+52 55 2890 7712" },
    },
    laboral: {
      hireDate: "2025-04-01",
      contractType: "tiempo_completo",
      leader: { id: "00000000-0000-4000-8000-0000000000a2", name: "Paul Martínez" },
    },
    vacaciones: {
      periodLabel: "2026",
      totalDays: 16,
      usedDays: 8,
      availableDays: 8,
      next: { startOn: "2027-02-17", endOn: "2027-02-21", days: 5 },
    },
    can: { edit: true, changePhoto: true, manageSkills: true, manageReviews: true, manageBenefits: true },
    ...overrides,
  };
}
