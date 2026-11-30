"use client";

import { useEffect } from "react";

/** Abre el diálogo de impresión al cargar el reporte ("Guardar como PDF"). */
export function AutoPrint() {
  useEffect(() => {
    document.body.classList.add("printing-report");
    const t = setTimeout(() => window.print(), 400);
    return () => {
      clearTimeout(t);
      document.body.classList.remove("printing-report");
    };
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white print:hidden"
    >
      Imprimir / Guardar PDF
    </button>
  );
}
