import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/dal";
import { buildXlsx, type Cell } from "@/lib/xlsx";
import { fmtDay, loadReport, parseFilters } from "@/lib/report";

const TZ = "America/Tegucigalpa";

const money = (v: number): Cell => ({ v: Math.round(v * 100) / 100, s: "m" });
const head = (...labels: string[]): Cell[] => labels.map((l) => ({ v: l, s: "b" }));

/** Excel (.xlsx) del periodo y filtros elegidos: resumen, por día, cobrador, ruta y todos los boletos. */
export async function GET(request: NextRequest) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") {
    return new NextResponse("No autorizado", { status: 403 });
  }

  const params = Object.fromEntries(request.nextUrl.searchParams) as Record<string, string>;
  const filters = parseFilters(params);
  const supabase = await createSupabaseServerClient();

  let r;
  try {
    r = await loadReport(supabase, filters);
  } catch (err) {
    return new NextResponse(err instanceof Error ? err.message : "Error", { status: 500 });
  }
  const t = r.totals;

  const resumen: Cell[][] = [
    [{ v: "Trans. Chávez — reporte de ingresos", s: "b" }],
    [],
    ["Periodo", `${fmtDay(filters.desde)} al ${fmtDay(filters.hasta)}`],
    ["Cobrador", r.cobradorLabel],
    ["Ruta", r.routeLabel],
    [],
    ["Ingresos", money(t.revenue)],
    ["Viajes", t.trips],
    ["Boletos", t.tickets],
    ["Pasajeros", t.passengers],
    ["Boletos con descuento de tercera edad", r.discountedTickets],
    ["Promedio por viaje", money(t.trips ? t.revenue / t.trips : 0)],
    [],
    ["Generado", new Date().toLocaleString("es-HN", { timeZone: TZ })],
  ];

  const porDia: Cell[][] = [
    head("Fecha", "Viajes", "Boletos", "Pasajeros", "Ingresos"),
    ...r.byDay.map((d): Cell[] => [fmtDay(d.date), d.trips, d.tickets, d.passengers, money(d.revenue)]),
    [{ v: "Total", s: "b" }, t.trips, t.tickets, t.passengers, money(t.revenue)],
  ];
  const group = (label: string, rows: typeof r.byCobrador): Cell[][] => [
    head(label, "Viajes", "Boletos", "Pasajeros", "Ingresos"),
    ...rows.map((g): Cell[] => [g.name, g.trips, g.tickets, g.passengers, money(g.revenue)]),
  ];
  const boletos: Cell[][] = [
    head("N.º boleto", "Fecha y hora", "Ruta", "Sube en", "Baja en", "Cobrador", "Pasajeros", "Precio c/u", "Descuento (L)", "Total"),
    ...r.tickets.map((k): Cell[] => [
      k.number,
      new Date(k.at).toLocaleString("es-HN", { timeZone: TZ, hour12: false }),
      k.route, k.boarding, k.alighting, k.cobrador,
      k.passengers, money(k.unit), k.discount, money(k.total),
    ]),
  ];

  const file = buildXlsx([
    { name: "Resumen", rows: resumen, widths: [36, 28] },
    { name: "Por día", rows: porDia, widths: [14, 10, 10, 12, 16] },
    { name: "Por cobrador", rows: group("Cobrador", r.byCobrador), widths: [26, 10, 10, 12, 16] },
    { name: "Por ruta", rows: group("Ruta", r.byRoute), widths: [30, 10, 10, 12, 16] },
    { name: "Boletos", rows: boletos, widths: [20, 20, 28, 18, 18, 20, 11, 12, 12, 14] },
  ]);

  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="trans-chavez-${filters.desde}_${filters.hasta}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
