"use client";

/** Abre el diálogo de impresión del navegador: ahí se elige "Guardar como PDF". */
export function PrintButton({ label = "PDF" }: { label?: string }) {
  function print() {
    // La clase deja imprimir toda la página (el estilo del boleto solo imprime el recibo)
    document.body.classList.add("printing-report");
    const cleanup = () => {
      document.body.classList.remove("printing-report");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  }
  return (
    <button
      type="button"
      onClick={print}
      className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 shadow-xs hover:bg-slate-100"
    >
      {label}
    </button>
  );
}
