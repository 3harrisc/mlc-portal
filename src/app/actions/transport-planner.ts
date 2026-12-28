"use server";

/**
 * Sends routed loads to the transport planner.
 *
 * The planner is a separate app on the same database. It owns the
 * `planner_queue` table: this side adds rows, and the planner turns each into a
 * job, or leaves it waiting until its week has been created there. Row level
 * security limits the table to admins and stops placed rows being removed.
 */

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { sameLoad, type PlannerLoad, type SentLoad } from "@/lib/portal/planner-queue";

// Previews of this app feed the test planner, never the live one.
const PLANNER = process.env.VERCEL_ENV === "production" ? "live" : "review";
const COLUMNS = "id, date, customer, area, postcodes, ref, status, note";

const loadSchema = z
  .object({
    date: z.iso.date(),
    customer: z.string().trim().min(1).max(100),
    area: z.string().trim().max(60),
    postcodes: z.string().trim().min(1).max(400),
    drops: z.number().int().min(1).max(99),
    ref: z.string().trim().max(60),
    vehicle: z.string().trim().max(30),
    booking: z.string().trim().max(200),
    collect: z.string().trim().max(60),
    at_base: z.boolean(),
    backload: z.boolean(),
    run_days: z.number().int().min(1).max(14),
    run_day: z.number().int().min(1),
  })
  .refine((x) => x.run_day <= x.run_days);

async function adminClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  return profile?.role === "admin" ? supabase : null;
}

function explain(error: { code?: string; message: string }): string {
  return error.code === "PGRST205" || error.code === "42P01"
    ? "The link to the transport planner isn't switched on yet."
    : error.message;
}

/** The latest loads sent, newest first. */
export async function listSentLoads(): Promise<{ loads?: SentLoad[]; error?: string }> {
  const supabase = await adminClient();
  if (!supabase) return { error: "Admin access required" };
  const { data, error } = await supabase
    .from("planner_queue")
    .select(COLUMNS)
    .eq("planner", PLANNER)
    .order("created_at", { ascending: false })
    .limit(8);
  return error ? { error: explain(error) } : { loads: data as SentLoad[] };
}

/**
 * Sends one load per date. One still waiting for the same day is replaced. One
 * already in the planner comes back as `already` and nothing is sent, unless
 * `again` is set.
 */
export async function sendLoads(
  loads: PlannerLoad[],
  again = false,
): Promise<{ sent?: number; already?: string[]; error?: string }> {
  const supabase = await adminClient();
  if (!supabase) return { error: "Admin access required" };
  const parsed = z.array(loadSchema).min(1).max(260).safeParse(loads);
  if (!parsed.success) return { error: "Check the date, customer and stops, then try again." };

  const { data, error } = await supabase
    .from("planner_queue")
    .select(COLUMNS)
    .eq("planner", PLANNER)
    .eq("customer", parsed.data[0].customer)
    .in("date", parsed.data.map((x) => x.date));
  if (error) return { error: explain(error) };

  const earlier = (data as SentLoad[]).filter((x) => parsed.data.some((y) => sameLoad(x, y)));
  const already = earlier.filter((x) => x.status === "placed" || x.status === "there");
  if (already.length && !again) return { already: [...new Set(already.map((x) => x.date))].sort() };

  const waiting = earlier.filter((x) => !already.includes(x)).map((x) => x.id);
  if (waiting.length) {
    const removed = await supabase.from("planner_queue").delete().in("id", waiting).select("id");
    if (removed.error) return { error: explain(removed.error) };
    // The planner took one in the moment between reading and removing it.
    if (removed.data.length < waiting.length)
      return { error: "The planner has just picked this load up. Check it there before sending again." };
  }
  const added = await supabase
    .from("planner_queue")
    .insert(parsed.data.map((x) => ({ ...x, planner: PLANNER })));
  return added.error ? { error: explain(added.error) } : { sent: parsed.data.length };
}

/** Takes back a load the planner hasn't added. */
export async function removeSentLoad(id: string): Promise<{ error?: string }> {
  const supabase = await adminClient();
  if (!supabase) return { error: "Admin access required" };
  const { data, error } = await supabase
    .from("planner_queue")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) return { error: explain(error) };
  return data.length ? {} : { error: "That load is already in the planner. Delete it there instead." };
}
