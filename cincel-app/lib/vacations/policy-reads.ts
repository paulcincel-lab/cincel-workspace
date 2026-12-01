import "server-only";

import { db } from "@/lib/db/client";
import * as ledgerRepository from "@/lib/repositories/vacation-ledger-repository";
import * as policyRepository from "@/lib/repositories/vacation-policy-repository";
import type { AjustesVacacionesPageData, VacationBalanceRow } from "@/lib/types/vacation-policy";
import { ledgerBalance } from "@/lib/vacations/ledger";
import { vacationsToday } from "@/lib/vacations/reads";

/** The Saldos rows of `staffIds` (everyone when omitted): ledger balance per active person. */
export async function loadBalanceRows(staffIds?: string[]): Promise<VacationBalanceRow[]> {
  const [policy, people] = await Promise.all([policyRepository.getVacationPolicy(db), policyRepository.listBalancePeople(db)]);
  const chosen = staffIds ? people.filter((p) => staffIds.includes(p.staffId)) : people;
  const entries = await ledgerRepository.listLedgerEntriesFor(
    chosen.map((p) => p.staffId),
    db,
  );
  const today = vacationsToday();
  return chosen.map((person) => ({
    staffId: person.staffId,
    name: person.name,
    overrideDays: person.overrideDays,
    balance: ledgerBalance({
      entries: entries.filter((e) => e.staffId === person.staffId),
      policy,
      startDate: person.startDate,
      today,
    }),
  }));
}

/** Everything Ajustes › Vacaciones shows. No capability check: the caller did it. */
export async function loadVacacionesPageData(year: number = Number(vacationsToday().slice(0, 4))): Promise<AjustesVacacionesPageData> {
  const [policy, absenceTypes, holidays, balances] = await Promise.all([
    policyRepository.getVacationPolicy(db),
    ledgerRepository.listAbsenceTypes({}, db),
    ledgerRepository.listHolidays({ from: `${year}-01-01`, to: `${year}-12-31` }, db),
    loadBalanceRows(),
  ]);
  return { policy, absenceTypes, holidaysYear: year, holidays, balances };
}
