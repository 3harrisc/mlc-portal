/**
 * Turns a planned route into the load the transport planner picks up.
 *
 * The planner writes the job as "area · postcode districts", e.g.
 * "Top Scotch · IV30, AB51, AB12, DD5", so that is what gets worked out here.
 */

import { isoWeekNum } from "@/lib/iso-week";
import type { LegRow, ScheduleRow, Stop } from "@/lib/portal/planning";
import { normalizePostcode } from "@/lib/postcode-utils";

export interface PlannerLoad {
  date: string;
  customer: string;
  area: string;
  postcodes: string;
  drops: number;
  ref: string;
  vehicle: string;
  booking: string;
  collect: string;
  at_base: boolean;
  backload: boolean;
  run_days: number;
  run_day: number;
}

export type PlannerStatus = "waiting" | "placed" | "there" | "stopped";

export interface SentLoad {
  id: string;
  date: string;
  customer: string;
  area: string;
  postcodes: string;
  ref: string;
  status: PlannerStatus;
  note: string;
}

export const AREAS = [
  "Top Scotch",
  "Scotland",
  "North East",
  "Yorkshire",
  "North West",
  "East Counties",
  "Midlands",
  "West London",
  "East London",
  "South Coast",
  "South West",
  "Cornish",
  "Wales",
];

const LETTERS: Record<string, string> = {
  "Top Scotch": "AB IV DD KW PH KY HS ZE",
  Scotland: "G KA EH DG FK ML PA TD",
  "North East": "NE DH SR TS DL",
  Yorkshire: "BD DN HD HG HU HX LS S WF YO",
  "North West": "BB BL CA CH CW FY L LA M OL PR SK WA WN",
  "East Counties": "CB CM CO IP LN NR PE SG SS",
  Midlands: "B CV DE DY HR LE MK NG NN ST SY TF WR WS WV",
  "West London": "HA HP NW OX RG SL SW TW UB W WD KT",
  "East London": "BR CR DA E EC EN IG LU N RM SE SM WC AL",
  "South Coast": "BN BH CT GU ME PO RH SO TN SP DT",
  "South West": "BA BS EX GL SN TA TQ",
  Cornish: "TR PL",
  Wales: "CF LD LL NP SA",
};
const AREA_OF = new Map(
  Object.entries(LETTERS).flatMap(([area, codes]) =>
    codes.split(" ").map((code) => [code, area] as const),
  ),
);

/** "AB51 0GN" → "AB51". */
export function district(postcode: string): string {
  return normalizePostcode(postcode).split(" ")[0];
}

/** Outward districts in drop order, each once. */
export function districts(stops: Pick<Stop, "postcode">[]): string {
  return [...new Set(stops.map((s) => district(s.postcode)))].join(", ");
}

/**
 * A first guess at the area name, for the operator to correct. The far end of
 * the run names it (one Aberdeen drop makes it a Top Scotch), otherwise the
 * area with most drops does.
 */
export function guessArea(stops: Pick<Stop, "postcode">[]): string {
  const areas = stops
    .map((s) => AREA_OF.get(district(s.postcode).replace(/\d.*$/, "")))
    .filter((a): a is string => !!a);
  for (const far of ["Top Scotch", "Scotland", "Cornish"]) {
    if (areas.includes(far)) return far;
  }
  let best = "";
  let most = 0;
  for (const area of areas) {
    const n = areas.filter((a) => a === area).length;
    if (n > most) [best, most] = [area, n];
  }
  return best;
}

/** One booking is just its time. Several say which drop each is for. */
export function bookings(stops: Pick<Stop, "postcode" | "time">[]): string {
  const booked = stops.filter((s) => s.time);
  if (stops.length === 1) return booked[0]?.time ?? "";
  return booked.map((s) => `${district(s.postcode)} ${s.time}`).join(", ");
}

/** Days the calculated schedule covers, counting the drive home. 1 when not calculated. */
export function scheduleDays(
  schedule: ScheduleRow[],
  legs: LegRow[],
  drops: number,
  serviceMins: number,
): number {
  const last = schedule[schedule.length - 1];
  const at = last?.at.match(/^(\d+):(\d+)(?: \+(\d+)d)?$/);
  if (!at) return 1;
  const home = legs.length > drops ? legs[legs.length - 1].mins : 0;
  const end =
    Number(at[3] ?? 0) * 1440 + Number(at[1]) * 60 + Number(at[2]) + serviceMins + home;
  return Math.min(14, Math.floor(end / 1440) + 1);
}

function day(date: string): Date {
  return new Date(date + "T00:00:00");
}

export function dayLabel(date: string): string {
  return day(date).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function isSunday(date: string): boolean {
  return day(date).getDay() === 0;
}

export function weekLabel(date: string): string {
  return `week ${isoWeekNum(day(date))}`;
}

/** "Top Scotch · IV30, AB51", as the planner shows it. */
export function deliveryLine(load: Pick<PlannerLoad, "area" | "postcodes">): string {
  return [load.area.trim(), load.postcodes].filter(Boolean).join(" · ");
}

/** The same load sent twice: same day and customer, and same reference (or same drops without one). */
export function sameLoad(
  a: Pick<PlannerLoad, "date" | "customer" | "ref" | "area" | "postcodes">,
  b: Pick<PlannerLoad, "date" | "customer" | "ref" | "area" | "postcodes">,
): boolean {
  const key = (x: typeof a) =>
    (x.ref.trim() || deliveryLine(x)).toLowerCase().replace(/\s+/g, " ");
  return a.date === b.date && a.customer === b.customer && key(a) === key(b);
}

export function statusText(load: Pick<SentLoad, "date" | "status" | "note">): string {
  if (load.status === "placed") return "In the planner";
  if (load.status === "there") return load.note || "Already in the planner";
  return load.note || `Queued for ${weekLabel(load.date)}`;
}
