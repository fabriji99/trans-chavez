import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AutoPrint } from "@/components/AutoPrint";
import { fmtDay, loadReport, parseFilters } from "@/lib/report";

const TICKET_LIMIT = 200;
const money = (v: number) => new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(v);

type SP = Promise<Record<string, string | undefined>>;

/** Reporte imprimible (PDF) con el periodo y filtros elegidos en el panel Exportar. */
export default async function ReportePage({ searchParams }: { searchParams: SP }) {
  const filters = parseFilters(await searchParams);
  const supabase = await createSupabaseServerClient();
  const r = await loadReport(supabase, filters);
  const t = r.totals;

  const th = "px-2 py-1.5 text-left text-xs font-bold text-slate-500";
  const td = "px-2 py-1.5 text-sm text-slate-900";

  const table = (label: string, rows: { name: string; trips: number; tickets: number; passengers: number; revenue: number }[]) => (
    <section className="break-inside-avoid">
      <h2 className="mb-2 font-display text-base font-extrabold text-slate-900">{label}</h2>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-slate-200">
            <th className={th}>{label.replace("Por ", "")}</th>
            <th className={th}>Viajes</th><th className={th}>Boletos</th><th className={th}>Pasajeros</th><th className={`${th} text-right`}>Ingresos</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.name} className="border-b border-slate-100">
              <td className={td}>{g.name}</td><td className={td}>{g.trips}</td><td className={td}>{g.tickets}</td><td className={td}>{g.passengers}</td>
              <td className={`${td} text-right font-bold`}>{money(g.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Trans. Chávez — reporte de ingresos</h1>
          <p className="text-sm text-slate-500">
            {fmtDay(filters.desde)} al {fmtDay(filters.hasta)} · Cobrador: {r.cobradorLabel} · Ruta: {r.routeLabel}
          </p>
        </div>
        <AutoPrint />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Ingresos", money(t.revenue)],
          ["Viajes", String(t.trips)],
          ["Boletos", String(t.tickets)],
          ["Pasajeros", String(t.passengers)],
          ["3ª edad", String(r.discountedTickets)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-xs font-bold text-slate-500">{k}</div>
            <div className="text-lg font-extrabold text-slate-900">{v}</div>
          </div>
        ))}
      </div>

      {table("Por día", r.byDay.map((d) => ({ ...d, name: fmtDay(d.date) })))}
      {table("Por cobrador", r.byCobrador)}
      {table("Por ruta", r.byRoute)}

      <section>
        <h2 className="mb-2 font-display text-base font-extrabold text-slate-900">Boletos</h2>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-slate-200">
              <th className={th}>N.º</th><th className={th}>Ruta</th><th className={th}>Sube / baja</th>
              <th className={th}>Cobrador</th><th className={th}>Pas.</th><th className={`${th} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {r.tickets.slice(0, TICKET_LIMIT).map((k) => (
              <tr key={k.number} className="border-b border-slate-100">
                <td className={td}>{k.number}{k.discount > 0 ? ` (−L${k.discount})` : ""}</td>
                <td className={td}>{k.route}</td>
                <td className={td}>{k.boarding} → {k.alighting}</td>
                <td className={td}>{k.cobrador}</td>
                <td className={td}>{k.passengers}</td>
                <td className={`${td} text-right font-bold`}>{money(k.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {r.tickets.length > TICKET_LIMIT && (
          <p className="mt-2 text-xs text-slate-500">
            Se muestran {TICKET_LIMIT} de {r.tickets.length} boletos. El Excel incluye todos.
          </p>
        )}
      </section>
    </div>
  );
}
