// Calendrier « Pilotage » (format iCalendar) pour l'abonnement de l'iPhone.
// Accès par lien secret ?t=… (table feed_tokens) ; rappel 10 min avant chaque tâche à faire.
import { createClient } from "npm:@supabase/supabase-js@2";

const VTZ = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Paris",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];
const CAT: Record<string, string> = { mobbuy: "Mobbuy", elec: "MET Power Elec", sport: "Sport", admin: "Admin", courses: "Courses", perso: "Perso", repos: "Repos" };
const esc = (s: string) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (l: string) => { const out: string[] = []; let s = l; while (s.length > 72) { out.push(s.slice(0, 72)); s = " " + s.slice(72); } out.push(s); return out.join("\r\n"); };
const pad = (n: number) => String(n).padStart(2, "0");
const local = (date: string, min: number) => {
  const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + Math.floor(min / 1440)); const m = ((min % 1440) + 1440) % 1440;
  return d.toISOString().slice(0, 10).replace(/-/g, "") + "T" + pad(Math.floor(m / 60)) + pad(m % 60) + "00";
};

Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[a-f0-9]{36}$/.test(t)) return new Response("Introuvable", { status: 404 });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: tok } = await sb.from("feed_tokens").select("user_id").eq("token", t).maybeSingle();
  if (!tok) return new Response("Introuvable", { status: 404 });
  const { data: rows, error } = await sb.from("items").select("id,data").eq("user_id", tok.user_id).eq("kind", "task");
  if (error) return new Response("Erreur", { status: 500 });
  const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Belkacem//Pilotage//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Pilotage", "X-WR-TIMEZONE:Europe/Paris", "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M", ...VTZ];
  for (const r of rows ?? []) {
    const d = r.data ?? {};
    if (!d.date || !d.start || d.date < since || d.status === "later" || !/^\d{2}:\d{2}$/.test(d.start)) continue;
    const s = +d.start.slice(0, 2) * 60 + +d.start.slice(3, 5), dur = Math.max(5, +d.dur || 30), done = d.status === "done";
    lines.push("BEGIN:VEVENT", `UID:${r.id}@pilotage-belkacem`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Paris:${local(d.date, s)}`, `DTEND;TZID=Europe/Paris:${local(d.date, s + dur)}`,
      fold(`SUMMARY:${done ? "✓ " : ""}${esc(d.title)}`), fold(`DESCRIPTION:${esc((CAT[d.cat] ?? "Perso") + (d.pri === 1 ? " · P1" : ""))}`),
      `CATEGORIES:${esc(CAT[d.cat] ?? "Perso")}`, "TRANSP:OPAQUE");
    if (!done) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", fold(`DESCRIPTION:${esc(d.title)}`), "TRIGGER:-PT10M", "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n") + "\r\n", { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-cache" } });
});
