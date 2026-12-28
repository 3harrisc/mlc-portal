"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { listSentLoads, removeSentLoad, sendLoads } from "@/app/actions/transport-planner";
import { normalizePostcode } from "@/lib/postcode-utils";
import { parseStopsFromRawText, type LegRow, type ScheduleRow } from "@/lib/portal/planning";
import {
  AREAS,
  bookings,
  dayLabel,
  deliveryLine,
  districts,
  guessArea,
  isSunday,
  scheduleDays,
  statusText,
  weekLabel,
  type PlannerLoad,
  type SentLoad,
} from "@/lib/portal/planner-queue";
import Icon from "./Icon";
import { useToast } from "./ToastContext";

interface Props {
  customer: string;
  /** The customer's own base, to tell a normal collection from a one-off. */
  basePostcode?: string | null;
  /** One load is sent per date. */
  dates: string[];
  rawText: string;
  backload: boolean;
  fromPostcode: string;
  collectFromPostcode: string;
  collectionTime: string;
  collectionDate: string;
  vehicle: string;
  loadRef: string;
  scheduleRows: ScheduleRow[];
  legRows: LegRow[];
  serviceMins: number;
}

const PILL = { waiting: "loading", placed: "delivered", there: "delivered", stopped: "delayed" };

export default function SendToPlanner(p: Props) {
  const { showToast } = useToast();
  const stops = useMemo(() => parseStopsFromRawText(p.rawText, { open: "", close: "" }), [p.rawText]);
  const skipped = p.rawText.split(/\r?\n/).filter((l) => l.trim()).length - stops.length;

  // What the operator typed over the worked-out values, and the values it was
  // typed over, so a different route starts from its own again.
  const postcodes = districts(stops);
  const guess = guessArea(stops);
  const worked = scheduleDays(p.scheduleRows, p.legRows, stops.length, p.serviceMins);
  const [typedArea, setTypedArea] = useState({ postcodes: "", area: "" });
  const [typedDays, setTypedDays] = useState({ worked: 0, postcodes: "", days: 1, day: 1 });
  const area = typedArea.postcodes === postcodes ? typedArea.area : guess;
  const mine = typedDays.worked === worked && typedDays.postcodes === postcodes;
  const days = mine ? typedDays.days : worked;
  const runDay = mine ? Math.min(typedDays.day, days) : 1;
  const setDays = (next: { days?: number; day?: number }) =>
    setTypedDays({ worked, postcodes, days, day: runDay, ...next });

  const [sent, setSent] = useState<SentLoad[]>([]);
  const [problem, setProblem] = useState("");
  const [already, setAlready] = useState<{ load: string; dates: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const r = await listSentLoads().catch(() => ({ error: "Couldn't check the planner.", loads: undefined }));
    setProblem(r.error ?? "");
    if (r.loads) setSent(r.loads);
  }, []);
  useEffect(() => {
    void refresh();
    // Coming back from the planner's tab is when a status is likely to have changed.
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  const from = normalizePostcode(p.backload ? p.collectFromPostcode : p.fromPostcode);
  const collectsOn =
    p.collectionDate && p.collectionDate !== p.dates[0] ? ` ${dayLabel(p.collectionDate)}` : "";
  const collection =
    p.backload && (p.collectionTime || collectsOn)
      ? `Collect${collectsOn}${p.collectionTime ? ` ${p.collectionTime}` : ""}`
      : "";
  const loads: PlannerLoad[] = p.dates.map((date) => ({
    date,
    customer: p.customer,
    area: area.trim(),
    postcodes,
    drops: stops.length,
    ref: p.loadRef.trim(),
    vehicle: p.vehicle.trim(),
    booking: [collection, bookings(stops)].filter(Boolean).join(", ").slice(0, 200),
    collect: from,
    at_base: !p.backload && !!p.basePostcode && normalizePostcode(p.basePostcode) === from,
    backload: p.backload,
    run_days: days,
    run_day: runDay,
  }));
  const loadKey = JSON.stringify(loads);
  const missing = !stops.length
    ? "Paste the postcodes first."
    : !p.customer
      ? "Pick a customer first."
      : !p.dates.length || p.dates.some((d) => !d)
        ? "Pick a date first."
        : p.backload && !from
          ? "Enter the collection postcode first."
          : "";

  async function send(again = false) {
    setBusy(true);
    try {
      const r = await sendLoads(loads, again);
      if (r.error) return showToast(r.error, "err");
      if (r.already) return setAlready({ load: loadKey, dates: r.already });
      setAlready(null);
      showToast(r.sent === 1 ? "Sent to the planner." : `${r.sent} loads sent to the planner.`);
      await refresh();
    } catch {
      showToast("Couldn't reach the planner. Check the list before trying again.", "err");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      const r = await removeSentLoad(id);
      showToast(r.error ?? "Taken back.", r.error ? "err" : "ok");
    } catch {
      showToast("Couldn't reach the planner.", "err");
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  const asking = already?.load === loadKey ? already.dates : null;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-header">
        <h3>Transport planner</h3>
        <span className="muted" style={{ fontSize: 11 }}>
          Adds this load as a job on its day
        </span>
      </div>
      <div className="card-body">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "1 1 180px", minWidth: 0 }}>
            <label htmlFor="planner-area">Area</label>
            <input
              id="planner-area"
              style={{ width: "100%" }}
              className="input"
              list="planner-areas"
              maxLength={60}
              value={area}
              onChange={(e) => setTypedArea({ postcodes, area: e.target.value })}
            />
            <datalist id="planner-areas">
              {AREAS.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>
          <div className="field" style={{ flex: "0 1 110px" }}>
            <label htmlFor="planner-days">Days out</label>
            <select
              id="planner-days"
              className="select"
              value={days}
              onChange={(e) => setDays({ days: Number(e.target.value) })}
            >
              {Array.from({ length: Math.max(7, days) }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </div>
          {days > 1 && (
            <div className="field" style={{ flex: "0 1 170px" }}>
              <label htmlFor="planner-day">
                {p.dates[0] ? `${dayLabel(p.dates[0])} is` : "This date is"}
              </label>
              <select
                id="planner-day"
                className="select"
                value={runDay}
                onChange={(e) => setDays({ day: Number(e.target.value) })}
              >
                {Array.from({ length: days }, (_, i) => (
                  <option key={i} value={i + 1}>
                    day {i + 1} of {days}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            className="btn primary lg"
            disabled={busy || !!missing}
            onClick={() => send()}
          >
            {busy ? "Working…" : p.dates.length > 1 ? `Send ${p.dates.length} to planner` : "Send to planner"}
          </button>
        </div>

        <div style={{ fontSize: 12.5, marginTop: 12 }} aria-live="polite">
          {missing ? (
            <span className="muted">{missing}</span>
          ) : (
            <>
              <span className="bold">{deliveryLine(loads[0])}</span>
              <span className="muted">
                {" "}
                · {p.customer}
                {loads[0].ref && ` · ${loads[0].ref}`} · {stops.length}{" "}
                {stops.length === 1 ? "drop" : "drops"} · {dayLabel(p.dates[0])}, {weekLabel(p.dates[0])}
                {p.dates.length > 1 && ` to ${dayLabel(p.dates[p.dates.length - 1])}`}
              </span>
            </>
          )}
          {!missing && skipped > 0 && (
            <div style={{ color: "var(--warn)", marginTop: 4 }}>
              {skipped === 1 ? "1 line has" : `${skipped} lines have`} no postcode, so{" "}
              {skipped === 1 ? "it isn't" : "they aren't"} counted.
            </div>
          )}
          {!missing && p.dates.some(isSunday) && (
            <div style={{ color: "var(--warn)", marginTop: 4 }}>
              The planner doesn&apos;t invoice Sundays. For a Sunday departure, use Monday&apos;s date
              and make it day 2.
            </div>
          )}
          {!missing && /montpellier/i.test(p.customer) && (
            <div style={{ color: "var(--warn)", marginTop: 4 }}>
              Montpellier runs already reach the planner from the Hub. Only send this one if it
              isn&apos;t there.
            </div>
          )}
          {asking && !missing && (
            <div className="row gap-8" style={{ color: "var(--warn)", marginTop: 8, flexWrap: "wrap" }}>
              Already sent and in the planner for {asking.map(dayLabel).join(", ")}. Change it there,
              or send it again if you deleted it.
              <button type="button" className="btn sm" disabled={busy} onClick={() => send(true)}>
                Send again
              </button>
            </div>
          )}
        </div>

        {(sent.length > 0 || problem) && (
          <div style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
            <div className="muted" style={{ fontSize: 11.5, marginBottom: 6 }}>
              {problem ||
                "Last sent. Queued loads go in by themselves when that week is created and the planner is open."}
            </div>
            {sent.map((x) => (
              <div
                key={x.id}
                className="row gap-8"
                style={{ fontSize: 12.5, padding: "5px 0", flexWrap: "wrap" }}
              >
                <span className={`pill ${PILL[x.status]}`}>
                  <span className="dot" />
                  {statusText(x)}
                </span>
                <span style={{ flex: "1 1 220px", minWidth: 0 }}>
                  {dayLabel(x.date)} · {deliveryLine(x)}
                  <span className="muted">
                    {" "}
                    · {x.customer}
                    {x.ref && ` · ${x.ref}`}
                  </span>
                </span>
                {x.status === "waiting" && (
                  <button
                    type="button"
                    className="btn sm ghost"
                    disabled={busy}
                    aria-label={`Take back ${deliveryLine(x)}`}
                    onClick={() => remove(x.id)}
                    style={{ color: "var(--err)" }}
                  >
                    <Icon name="x" size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
