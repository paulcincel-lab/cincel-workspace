import { formatWorkspaceDate } from "@/lib/dates/zoned-formatters";

/** Formatting of the worker profile (#1282): antigüedad, birthday, absence range and numbers in es-MX, with the year. */

const NUMBER = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });

/** "16", "7.5": days as es-MX numbers. */
export function formatDays(value: number): string {
  return NUMBER.format(Number.isFinite(value) ? value : 0);
}

/** "1 día", "8 días", "7.5 días". */
export function daysLabel(value: number): string {
  return `${formatDays(value)} ${value === 1 ? "día" : "días"}`;
}

/** "12 dic 2026"; "—" without a readable date. */
export function formatProfileDate(value: string | null | undefined): string {
  if (!value) return "—";
  return formatWorkspaceDate(value, { day: "numeric", month: "short", year: "numeric" }) ?? "—";
}

/** `MM-DD` as "14 de marzo"; null for anything else (the year is never known). */
export function formatBirthday(value: string | null | undefined): string | null {
  const match = /^(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // 2024 is a leap year: 02-29 stays valid.
  return formatWorkspaceDate(`2024-${match[1]}-${match[2]}`, { day: "numeric", month: "long" });
}

/** "17 – 21 feb 2027"; "17 feb – 3 mar 2027" across months; "28 dic 2026 – 4 ene 2027" across years; one day alone when both are equal. */
export function formatAbsenceRange(startOn: string, endOn: string): string {
  if (startOn === endOn) return formatProfileDate(startOn);
  const [sy, sm, sd] = startOn.split("-").map(Number);
  const [ey, em] = endOn.split("-").map(Number);
  if (sy === ey && sm === em) {
    const tail = formatWorkspaceDate(endOn, { day: "numeric", month: "short", year: "numeric" });
    return tail ? `${sd} – ${tail}` : "—";
  }
  if (sy === ey) {
    const head = formatWorkspaceDate(startOn, { day: "numeric", month: "short" });
    const tail = formatWorkspaceDate(endOn, { day: "numeric", month: "short", year: "numeric" });
    return head && tail ? `${head} – ${tail}` : "—";
  }
  return `${formatProfileDate(startOn)} – ${formatProfileDate(endOn)}`;
}

/** "1 año 8 meses", "3 meses", "Menos de un mes"; "—" without a hire date or when it is in the future. */
export function antiguedadLabel(hireDate: string | null | undefined, today: string): string {
  const from = /^(\d{4})-(\d{2})-(\d{2})/.exec(hireDate ?? "");
  const to = /^(\d{4})-(\d{2})-(\d{2})/.exec(today);
  if (!from || !to) return "—";
  let months = (Number(to[1]) - Number(from[1])) * 12 + (Number(to[2]) - Number(from[2]));
  if (Number(to[3]) < Number(from[3])) months -= 1;
  if (months < 0) return "—";
  if (months < 1) return "Menos de un mes";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years > 0 ? `${years} ${years === 1 ? "año" : "años"}` : null;
  const m = rest > 0 ? `${rest} ${rest === 1 ? "mes" : "meses"}` : null;
  return [y, m].filter(Boolean).join(" ");
}

/** Share of the available days over the total, 0 to 100; 0 without total. */
export function availablePercent(availableDays: number, totalDays: number): number {
  if (!(totalDays > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((availableDays / totalDays) * 100)));
}

/** "Mariana López (Pareja) · +52 55 2890 7712": the emergency contact in one line; null when it is empty. */
export function emergencyContactLine(contact: { name: string | null; relation: string | null; phone: string | null } | null): {
  who: string | null;
  phone: string | null;
} | null {
  if (!contact) return null;
  const who = contact.name ? (contact.relation ? `${contact.name} (${contact.relation})` : contact.name) : contact.relation;
  if (!who && !contact.phone) return null;
  return { who: who ?? null, phone: contact.phone };
}

/** Two-letter initials of a name. */
export function profileInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : (parts[0].charAt(1) ?? "");
  return `${first}${last}`.toUpperCase();
}
