import "server-only";

import { hondurasDay } from "@trans-chavez/shared";
import type { Profile, Route, Stop, Ticket } from "@trans-chavez/shared";
import type { createSupabaseServerClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface ReportFilters {
  /** Primer día (YYYY-MM-DD, hora de Honduras). */
  desde: string;
  /** Último día incluido. */
  hasta: string;
  cobrador: string | null;
  ruta: string | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DAYS = 366;
const PAGE = 1000;

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const validDay = (s: string | undefined): s is string =>
  !!s && DAY.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Lee y valida los filtros de la dirección; por defecto, el mes en curso completo. */
export function parseFilters(sp: Record<string, string | undefined>): ReportFilters {
  const today = hondurasDay(new Date());
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = `${today.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;

  let desde = validDay(sp.desde) ? sp.desde : monthStart;
  let hasta = validDay(sp.hasta) ? sp.hasta : monthEnd;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  if (addDays(desde, MAX_DAYS - 1) < hasta) hasta = addDays(desde, MAX_DAYS - 1);

  return {
    desde,
    hasta,
    cobrador: sp.cobrador && UUID.test(sp.cobrador) ? sp.cobrador : null,
    ruta: sp.ruta && UUID.test(sp.ruta) ? sp.ruta : null,
  };
}

export interface Totals {
  trips: number;
  tickets: number;
  passengers: number;
  revenue: number;
}
export interface Group extends Totals {
  name: string;
}
export interface TicketRow {
  number: string;
  at: string;
  route: string;
  boarding: string;
  alighting: string;
  cobrador: string;
  passengers: number;
  unit: number;
  discount: number;
  total: number;
}
export interface ReportData {
  filters: ReportFilters;
  cobradorLabel: string;
  routeLabel: string;
  totals: Totals;
  discountedTickets: number;
  byDay: (Totals & { date: string })[];
  byCobrador: Group[];
  byRoute: Group[];
  tickets: TicketRow[];
}

type TripRow = {
  id: string;
  route_id: string;
  cobrador_id: string;
  departure_at: string;
  tickets: Ticket[];
};

const revenueOf = (tk: Ticket[]) => tk.reduce((n, k) => n + k.fare_amount * k.passenger_count, 0);
const totalsOf = (trips: TripRow[]): Totals => {
  const tk = trips.flatMap((t) => t.tickets);
  return {
    trips: trips.length,
    tickets: tk.reduce((n, k) => n + k.passenger_count, 0),
    passengers: tk.reduce((n, k) => n + k.passenger_count, 0),
    revenue: revenueOf(tk),
  };
};

/** Viajes y boletos del periodo con los filtros aplicados, ya agrupados para el reporte. */
export async function loadReport(supabase: Supabase, f: ReportFilters): Promise<ReportData> {
  const from = `${f.desde}T00:00:00-06:00`;
  const to = `${addDays(f.hasta, 1)}T00:00:00-06:00`;

  const trips: TripRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = supabase
      .from("trips")
      .select("id, route_id, cobrador_id, departure_at, tickets(*)")
      .gte("departure_at", from)
      .lt("departure_at", to)
      .order("departure_at", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (f.cobrador) q = q.eq("cobrador_id", f.cobrador);
    if (f.ruta) q = q.eq("route_id", f.ruta);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as TripRow[]) ?? [];
    trips.push(...rows);
    if (rows.length < PAGE) break;
  }

  const [cobradoresRes, routesRes, stopsRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "cobrador"),
    supabase.from("routes").select("id, name"),
    supabase.from("stops").select("id, name"),
  ]);
  const cobradorName = new Map(((cobradoresRes.data as Pick<Profile, "id" | "full_name">[]) ?? []).map((c) => [c.id, c.full_name]));
  const routeName = new Map(((routesRes.data as Pick<Route, "id" | "name">[]) ?? []).map((r) => [r.id, r.name]));
  const stopName = new Map(((stopsRes.data as Pick<Stop, "id" | "name">[]) ?? []).map((s) => [s.id, s.name]));

  // Un renglón por día del periodo (los días sin viajes salen en cero)
  const days = new Map<string, TripRow[]>();
  for (let d = f.desde; d <= f.hasta; d = addDays(d, 1)) days.set(d, []);
  for (const t of trips) days.get(hondurasDay(t.departure_at))?.push(t);

  const group = (key: (t: TripRow) => string, label: (id: string) => string): Group[] =>
    [...new Set(trips.map(key))]
      .map((id) => ({ name: label(id), ...totalsOf(trips.filter((t) => key(t) === id)) }))
      .sort((a, b) => b.revenue - a.revenue);

  const tickets: TicketRow[] = trips
    .flatMap((t) => t.tickets.map((k) => ({ t, k })))
    .sort((a, b) => a.k.created_at.localeCompare(b.k.created_at))
    .map(({ t, k }) => ({
      number: k.ticket_number ?? "—",
      at: k.created_at,
      route: routeName.get(t.route_id) ?? "—",
      boarding: stopName.get(k.boarding_stop_id) ?? "—",
      alighting: stopName.get(k.alighting_stop_id) ?? "—",
      cobrador: cobradorName.get(t.cobrador_id) ?? "—",
      passengers: k.passenger_count,
      unit: k.fare_amount,
      discount: k.discount_percent ?? 0,
      total: k.fare_amount * k.passenger_count,
    }));

  return {
    filters: f,
    cobradorLabel: f.cobrador ? cobradorName.get(f.cobrador) ?? "—" : "Todos",
    routeLabel: f.ruta ? routeName.get(f.ruta) ?? "—" : "Todas",
    totals: totalsOf(trips),
    discountedTickets: tickets.filter((k) => k.discount > 0).length,
    byDay: [...days].map(([date, ts]) => ({ date, ...totalsOf(ts) })),
    byCobrador: group((t) => t.cobrador_id, (id) => cobradorName.get(id) ?? "—"),
    byRoute: group((t) => t.route_id, (id) => routeName.get(id) ?? "—"),
    tickets,
  };
}

export const fmtDay = (d: string) => d.split("-").reverse().join("/");
