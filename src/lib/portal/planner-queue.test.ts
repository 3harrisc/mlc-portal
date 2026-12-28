import { describe, expect, it } from "vitest";
import {
  bookings,
  districts,
  guessArea,
  isSunday,
  sameLoad,
  scheduleDays,
  statusText,
} from "./planner-queue";

const stops = (...codes: string[]) => codes.map((postcode) => ({ postcode }));
const row = (at: string) => ({ kind: "service" as const, label: "", minutes: 25, at });
const legs = (...mins: number[]) => mins.map((m) => ({ label: "", mins: m, km: 1 }));

describe("districts", () => {
  it("keeps drop order and lists each district once", () => {
    expect(districts(stops("IV30 1AA", "AB51 0AA", "ab510ab", "DD5 1AA"))).toBe(
      "IV30, AB51, DD5",
    );
  });
});

describe("guessArea", () => {
  it("names the run by its far end", () => {
    expect(guessArea(stops("LS9 0AA", "LS1 1AA", "AB12 3AA"))).toBe("Top Scotch");
    expect(guessArea(stops("G1 1AA", "CA1 1AA", "CA2 1AA"))).toBe("Scotland");
    expect(guessArea(stops("EX1 1AA", "TA1 1AA", "TR1 1AA"))).toBe("Cornish");
  });
  it("otherwise takes the area with most drops", () => {
    expect(guessArea(stops("B1 1AA", "M1 1AA", "L3 1AA"))).toBe("North West");
    expect(guessArea(stops("SW1A 1AA"))).toBe("West London");
  });
  it("is blank when it has nothing to go on", () => {
    expect(guessArea([])).toBe("");
    expect(guessArea(stops("BT1 1AA"))).toBe("");
  });
});

describe("bookings", () => {
  it("shows a single drop's time alone and names the drop when there are several", () => {
    expect(bookings([{ postcode: "LS9 0AA", time: "14:00" }])).toBe("14:00");
    expect(
      bookings([{ postcode: "LS9 0AA", time: "14:00" }, { postcode: "DN2 1AA" }]),
    ).toBe("LS9 14:00");
    expect(bookings(stops("LS9 0AA"))).toBe("");
  });
});

describe("scheduleDays", () => {
  it("counts days through to getting home", () => {
    expect(scheduleDays([row("08:00"), row("14:00")], legs(300, 300), 1, 25)).toBe(1);
    expect(scheduleDays([row("20:00")], legs(300, 300), 1, 25)).toBe(2);
    expect(scheduleDays([row("20:00")], legs(300), 1, 25)).toBe(1);
    expect(scheduleDays([row("09:00 +2d")], [], 1, 25)).toBe(3);
  });
  it("is one day before the route is calculated", () => {
    expect(scheduleDays([], [], 3, 25)).toBe(1);
  });
});

describe("sameLoad", () => {
  const a = { date: "2027-01-04", customer: "X", ref: "Z01-02", area: "Scotland", postcodes: "G1" };
  it("goes by reference, then by drops when there is none", () => {
    expect(sameLoad(a, { ...a, ref: " z01-02", postcodes: "G2" })).toBe(true);
    expect(sameLoad(a, { ...a, date: "2027-01-05" })).toBe(false);
    expect(sameLoad({ ...a, ref: "" }, { ...a, ref: "" })).toBe(true);
    expect(sameLoad({ ...a, ref: "" }, { ...a, ref: "", postcodes: "G2" })).toBe(false);
  });
});

describe("statusText", () => {
  it("says which week a queued load is for", () => {
    expect(statusText({ date: "2027-01-04", status: "waiting", note: "" })).toBe("Queued for week 1");
    expect(statusText({ date: "2027-01-04", status: "waiting", note: "No empty row." })).toBe("No empty row.");
    expect(statusText({ date: "2027-01-04", status: "placed", note: "" })).toBe("In the planner");
  });
  it("knows a Sunday", () => {
    expect(isSunday("2027-01-03")).toBe(true);
    expect(isSunday("2027-01-04")).toBe(false);
  });
});
