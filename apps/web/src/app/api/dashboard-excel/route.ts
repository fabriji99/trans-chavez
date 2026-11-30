import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/dal";
import { buildXlsx, type Cell } from "@/lib/xlsx";
import { hondurasDay } from "@trans-chavez/shared";
import type { Profile, Route, Stop, Ticket } from "@trans-chavez/shared";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const TZ = "America/Tegucigalpa";
const PAGE = 1000;

type TripRow = {
  id: string;
  route_id: string;
  cobrador_id: string;
  departure_at: string;
  tickets: Ticket[];
};

const money = (v: number): Cell => ({ v: Math.round(v * 100) / 100, s: "m" });
const head = (...labels: string[]): Cell[] => labels.map((l) => ({ v: l, s: "b" }));
const revenueOf = (t: Ticket[]) => t.reduce((n, k) => n + k.fare_amount * k.passenger_count, 0);

/** Excel (.xlsx) con el resumen del mes del dashboard: por día, cobrador, ruta y todos los boletos. */
export async function GET(request: NextRequest) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") {
    return new NextResponse("No autorizado", { status: 403 });
  }

  const mes = request.nextUrl.searchParams.get("mes") ?? hondurasDay(new Date()).slice(0, 7);
  const match = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    return new NextResponse("Mes inválido", { status: 400 });
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const from = `${match[1]}-${match[2]}-01T00:00:00-06:00`;
  const to = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00-06:00`;
  const daysInMonth = new Date(year, month, 0).getDate();

  const supabase = await createSupabaseServerClient();
  const trips: TripRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from("trips")
      .select("id, route_id, cobrador_id, departure_at, tickets(*)")
      .gte("departure_at", from)
      .lt("departure_at", to)
      .order("departure_at", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) return new NextResponse(error.message, { status: 500 });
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

  const allTickets = trips.flatMap((t) => t.tickets);
  const totalRevenue = revenueOf(allTickets);
  const totalPassengers = allTickets.reduce((n, k) => n + k.passenger_count, 0);

  // --- Resumen ---
  const resumen: Cell[][] = [
    [{ v: `Trans. Chávez — ${MONTHS[month - 1]} ${year}`, s: "b" }],
    [],
    ["Ingresos del mes", money(totalRevenue)],
    ["Viajes", trips.length],
    ["Boletos", allTickets.length],
    ["Pasajeros", totalPassengers],
    ["Promedio por viaje", money(trips.length ? totalRevenue / trips.length : 0)],
    [],
    ["Generado", new Date().toLocaleString("es-HN", { timeZone: TZ })],
  ];

  // --- Por día ---
  const byDay = new Map<string, { trips: number; tickets: number; pax: number; revenue: number }>();
  for (let d = 1; d <= daysInMonth; d++) {
    byDay.set(`${match[1]}-${match[2]}-${String(d).padStart(2, "0")}`, { trips: 0, tickets: 0, pax: 0, revenue: 0 });
  }
  for (const t of trips) {
    const acc = byDay.get(hondurasDay(t.departure_at));
    if (!acc) continue;
    acc.trips += 1;
    acc.tickets += t.tickets.length;
    acc.pax += t.tickets.reduce((n, k) => n + k.passenger_count, 0);
    acc.revenue += revenueOf(t.tickets);
  }
  const porDia: Cell[][] = [
    head("Fecha", "Viajes", "Boletos", "Pasajeros", "Ingresos"),
    ...[...byDay].map(([day, v]): Cell[] => [
      day.split("-").reverse().join("/"), v.trips, v.tickets, v.pax, money(v.revenue),
    ]),
    [{ v: "Total", s: "b" }, trips.length, allTickets.length, totalPassengers, money(totalRevenue)],
  ];

  // --- Por cobrador y por ruta ---
  const group = (key: (t: TripRow) => string, label: (id: string) => string): Cell[][] => {
    const ids = [...new Set(trips.map(key))];
    return ids
      .map((id) => {
        const ts = trips.filter((t) => key(t) === id);
        const tk = ts.flatMap((t) => t.tickets);
        return { name: label(id), trips: ts.length, tickets: tk.length, pax: tk.reduce((n, k) => n + k.passenger_count, 0), revenue: revenueOf(tk) };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .map((g): Cell[] => [g.name, g.trips, g.tickets, g.pax, money(g.revenue)]);
  };
  const porCobrador: Cell[][] = [
    head("Cobrador", "Viajes", "Boletos", "Pasajeros", "Ingresos"),
    ...group((t) => t.cobrador_id, (id) => cobradorName.get(id) ?? "—"),
  ];
  const porRuta: Cell[][] = [
    head("Ruta", "Viajes", "Boletos", "Pasajeros", "Ingresos"),
    ...group((t) => t.route_id, (id) => routeName.get(id) ?? "—"),
  ];

  // --- Boletos ---
  const boletos: Cell[][] = [
    head("N.º boleto", "Fecha y hora", "Ruta", "Sube en", "Baja en", "Cobrador", "Pasajeros", "Precio c/u", "Descuento %", "Total"),
    ...trips
      .flatMap((t) => t.tickets.map((k) => ({ t, k })))
      .sort((a, b) => a.k.created_at.localeCompare(b.k.created_at))
      .map(({ t, k }): Cell[] => [
        k.ticket_number ?? "—",
        new Date(k.created_at).toLocaleString("es-HN", { timeZone: TZ, hour12: false }),
        routeName.get(t.route_id) ?? "—",
        stopName.get(k.boarding_stop_id) ?? "—",
        stopName.get(k.alighting_stop_id) ?? "—",
        cobradorName.get(t.cobrador_id) ?? "—",
        k.passenger_count,
        money(k.fare_amount),
        k.discount_percent ?? 0,
        money(k.fare_amount * k.passenger_count),
      ]),
  ];

  const file = buildXlsx([
    { name: "Resumen", rows: resumen, widths: [26, 22] },
    { name: "Por día", rows: porDia, widths: [14, 10, 10, 12, 16] },
    { name: "Por cobrador", rows: porCobrador, widths: [26, 10, 10, 12, 16] },
    { name: "Por ruta", rows: porRuta, widths: [30, 10, 10, 12, 16] },
    { name: "Boletos", rows: boletos, widths: [20, 20, 28, 18, 18, 20, 11, 12, 12, 14] },
  ]);

  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="trans-chavez-${MONTHS[month - 1]}-${year}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
