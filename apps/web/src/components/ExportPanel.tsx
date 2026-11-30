"use client";

import { useState } from "react";

type Option = { id: string; name: string };
type Period = "semana" | "mes" | "trimestre" | "semestre" | "anio" | "personalizado";

const PERIODS: { id: Period; label: string }[] = [
  { id: "semana", label: "Última semana" },
  { id: "mes", label: "Este mes" },
  { id: "trimestre", label: "Trimestre" },
  { id: "semestre", label: "Semestre" },
  { id: "anio", label: "Año" },
  { id: "personalizado", label: "Personalizado" },
];

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Primer día del mes de hace `back` meses. */
function monthStart(today: string, back: number) {
  const [y, m] = today.split("-").map(Number);
  const idx = y * 12 + (m - 1) - back;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}-01`;
}

function range(period: Period, today: string): [string, string] {
  switch (period) {
    case "semana": return [addDays(today, -6), today];
    case "mes": return [monthStart(today, 0), today];
    case "trimestre": return [monthStart(today, 2), today];
    case "semestre": return [monthStart(today, 5), today];
    case "anio": return [monthStart(today, 11), today];
    default: return [monthStart(today, 0), today];
  }
}

const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900";

/** Elige periodo, cobrador y ruta ANTES de exportar; Excel y PDF usan los mismos filtros. */
export function ExportPanel({ today, cobradores, rutas }: { today: string; cobradores: Option[]; rutas: Option[] }) {
  const [period, setPeriod] = useState<Period>("mes");
  const [custom, setCustom] = useState<[string, string]>([monthStart(today, 0), today]);
  const [desde, hasta] = period === "personalizado" ? custom : range(period, today);

  return (
    <details className="group relative print:hidden">
      <summary className="cursor-pointer list-none rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 shadow-xs hover:bg-slate-100">
        Exportar ▾
      </summary>
      <form
        method="get"
        className="absolute right-0 z-20 mt-2 w-80 max-w-[90vw] space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
      >
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Periodo</label>
          <select className={field} value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-500">Desde</label>
            <input
              type="date"
              name="desde"
              required
              max={today}
              className={field}
              value={desde}
              readOnly={period !== "personalizado"}
              onChange={(e) => setCustom([e.target.value, custom[1]])}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-500">Hasta</label>
            <input
              type="date"
              name="hasta"
              required
              max={today}
              className={field}
              value={hasta}
              readOnly={period !== "personalizado"}
              onChange={(e) => setCustom([custom[0], e.target.value])}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Cobrador</label>
          <select name="cobrador" className={field} defaultValue="">
            <option value="">Todos</option>
            {cobradores.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Ruta</label>
          <select name="ruta" className={field} defaultValue="">
            <option value="">Todas</option>
            {rutas.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            formAction="/api/dashboard-excel"
            className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white hover:bg-blue-700"
          >
            Excel
          </button>
          <button
            type="submit"
            formAction="/reporte"
            formTarget="_blank"
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 hover:bg-slate-100"
          >
            PDF
          </button>
        </div>
      </form>
    </details>
  );
}
