import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TicketsMap, type MapPoint } from "@/components/TicketsMap";
import {
  directionLabel,
  formatDuration,
  hondurasDay,
  isTripLong,
  isTripOverdue,
  minutesOpen,
  missingSeqs,
  ticketPrefix,
  ticketSeq,
  tripDurationMinutes,
  TRIP_OPEN_ALERT_MINUTES,
} from "@trans-chavez/shared";
import type { Bus, Driver, Profile, Route, Stop, Ticket, Trip } from "@trans-chavez/shared";

const STATUS_LABEL: Record<Trip["status"], string> = {
  in_progress: "En curso",
  completed: "Finalizado",
};

const money = (value: number) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(value);

export default async function ViajeDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: tripData } = await supabase.from("trips").select("*").eq("id", id).maybeSingle();
  if (!tripData) notFound();
  const trip = tripData as Trip;

  const [ticketsRes, routeRes, stopsRes, busRes, cobradorRes, driverRes] = await Promise.all([
    supabase.from("tickets").select("*").eq("trip_id", id).order("created_at", { ascending: false }),
    supabase.from("routes").select("*").eq("id", trip.route_id).single(),
    supabase.from("stops").select("*").eq("route_id", trip.route_id),
    supabase.from("buses").select("*").eq("id", trip.bus_id).maybeSingle(),
    supabase.from("profiles").select("*").eq("id", trip.cobrador_id).maybeSingle(),
    trip.driver_id
      ? supabase.from("drivers").select("*").eq("id", trip.driver_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const tickets = (ticketsRes.data as Ticket[]) ?? [];
  const route = routeRes.data as Route;
  const tz = "America/Tegucigalpa";
  const located = tickets
    .filter((t) => t.lat != null && t.lng != null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const stopById = new Map(((stopsRes.data as Stop[]) ?? []).map((s) => [s.id, s]));
  const mapPoints: MapPoint[] = located.map((t, idx) => ({
    n: idx + 1,
    lat: t.lat as number,
    lng: t.lng as number,
    title: t.ticket_number ?? `Boleto ${idx + 1}`,
    detail: `${new Date(t.created_at).toLocaleTimeString("es-HN", { timeZone: tz, hour: "2-digit", minute: "2-digit" })} · ${stopById.get(t.boarding_stop_id)?.name ?? "—"} → ${stopById.get(t.alighting_stop_id)?.name ?? "—"} · ${t.passenger_count} pas.`,
  }));
  const bus = busRes.data as Bus | null;
  const cobrador = cobradorRes.data as Profile | null;
  const driver = driverRes.data as Driver | null;

  // Control de numeración: boletos del cobrador ese día y consecutivos que faltan
  let missing: number[] = [];
  let missingPrefix = "";
  if (cobrador?.code) {
    missingPrefix = ticketPrefix(cobrador.code, hondurasDay(trip.departure_at));
    const { data: dayRows } = await supabase
      .from("tickets")
      .select("ticket_number")
      .like("ticket_number", `${missingPrefix}-%`);
    const seqs = ((dayRows as { ticket_number: string }[]) ?? [])
      .map((r) => ticketSeq(r.ticket_number, missingPrefix))
      .filter((n): n is number => n !== null);
    missing = missingSeqs(seqs);
  }

  const durationMin = tripDurationMinutes(trip);
  const long = isTripLong(trip);
  const passengers = tickets.reduce((n, t) => n + t.passenger_count, 0);
  const total = tickets.reduce((n, t) => n + t.fare_amount * t.passenger_count, 0);

  const TZ = "America/Tegucigalpa";
  const fmt = (iso: string) => new Date(iso).toLocaleString("es-HN", { timeZone: TZ });
  // Minutos entre que el cobrador finalizó y el servidor recibió el viaje
  const syncDelay =
    trip.ended_at && trip.synced_at
      ? Math.round((new Date(trip.synced_at).getTime() - new Date(trip.ended_at).getTime()) / 60_000)
      : null;

  return (
    <div className="space-y-8">
      <div>
        <Link href="/viajes" className="text-sm text-slate-500 hover:underline">
          ‹ Viajes
        </Link>
        <h1 className="mt-1 font-display text-lg font-bold text-slate-900">
          {directionLabel(route, trip.direction)}
        </h1>
        <p className="text-sm text-slate-500">
          {new Date(trip.departure_at).toLocaleString("es-HN", { timeZone: "America/Tegucigalpa" })} · Bus {bus?.plate ?? "—"} ·
          Cobrador {cobrador?.full_name ?? "—"} · Chofer {driver?.full_name ?? "—"} ·{" "}
          {STATUS_LABEL[trip.status]}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {trip.scheduled_at
            ? `Horario ${new Date(trip.scheduled_at).toLocaleTimeString("es-HN", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })} · `
            : "Sin horario asignado · "}
          {trip.started_at ? `Abierto (hora real) ${fmt(trip.started_at)}` : ""}
          {trip.ended_at ? ` · Finalizado ${fmt(trip.ended_at)}` : ""}
          {trip.synced_at ? ` · Sincronizado ${fmt(trip.synced_at)}` : " · Sin hora de sincronización"}
          {syncDelay !== null && syncDelay > 0 ? ` (${syncDelay} min después de finalizar)` : ""}
        </p>
        {long && trip.status === "completed" && durationMin !== null && (
          <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            Este viaje duró {formatDuration(durationMin)} (más de {TRIP_OPEN_ALERT_MINUTES} min).
          </p>
        )}
        {isTripOverdue(trip) && (
          <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            Este viaje lleva {minutesOpen(trip)} min abierto (límite {TRIP_OPEN_ALERT_MINUTES} min).
          </p>
        )}
      </div>

      {missing.length > 0 && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          Faltan boletos en la numeración de {cobrador?.full_name} ese día:{" "}
          {missing.map((n) => `${missingPrefix}-${String(n).padStart(4, "0")}`).join(", ")}. Pueden ser
          boletos aún sin sincronizar o cobros sin registrar.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-4">
        {[
          { label: "Boletos (pasajeros)", value: String(passengers), alert: false },
          { label: "Total cobrado", value: money(total), alert: false },
          {
            label: "Cierre",
            value: trip.ended_at
              ? new Date(trip.ended_at).toLocaleTimeString("es-HN", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })
              : "En curso",
            alert: false,
          },
          {
            label: "Duración",
            value: durationMin !== null ? formatDuration(durationMin) : "—",
            alert: long,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`rounded-2xl border shadow-xs p-3 sm:p-4 ${stat.alert ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}
          >
            <p className={`text-xs ${stat.alert ? "text-red-600" : "text-slate-500"}`}>{stat.label}</p>
            <p className={`mt-1 text-base font-semibold sm:text-xl ${stat.alert ? "text-red-700" : "text-slate-900"}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-extrabold text-slate-900">Mapa de cobros</h2>
          <p className="text-xs text-slate-500">
            {mapPoints.length} de {tickets.length} cobros con ubicación · el número indica el orden de cobro
          </p>
        </div>
        {mapPoints.length > 0 ? (
          <TicketsMap points={mapPoints} />
        ) : (
          <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">
            Este viaje no tiene boletos con ubicación (la app los registra con GPS al cobrar).
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs p-4 sm:p-5">
        <div className="overflow-x-auto">
<table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-2">N.º boleto</th>
              <th className="py-2">Hora</th>
              <th className="py-2">Sube en</th>
              <th className="py-2">Baja en</th>
              <th className="py-2 text-right">Pasajeros</th>
              <th className="py-2 text-right">Precio c/u</th>
              <th className="py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id} className="border-b border-slate-100">
                <td className="py-2 font-mono text-xs text-slate-700">{t.ticket_number ?? "—"}</td>
                <td className="py-2 text-slate-900">
                  {new Date(t.created_at).toLocaleTimeString("es-HN", {
                    timeZone: "America/Tegucigalpa",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="py-2 text-slate-600">{stopById.get(t.boarding_stop_id)?.name ?? "—"}</td>
                <td className="py-2 text-slate-600">{stopById.get(t.alighting_stop_id)?.name ?? "—"}</td>
                <td className="py-2 text-right text-slate-600">
                  {t.passenger_count}
                  {((t.discount_amount ?? 0) > 0 || (t.discount_percent ?? 0) > 0) && (
                      <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        3ª edad −{(t.discount_amount ?? 0) > 0 ? `L${t.discount_amount}` : `${t.discount_percent}%`}
                      </span>
                    )}
                </td>
                <td className="py-2 text-right text-slate-600">{money(t.fare_amount)}</td>
                <td className="py-2 text-right text-slate-900">
                  {money(t.fare_amount * t.passenger_count)}
                </td>
              </tr>
            ))}
            {tickets.length === 0 && (
              <tr>
                <td colSpan={7} className="py-4 text-center text-slate-400">
                  Este viaje aún no tiene boletos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
</div>
      </section>
    </div>
  );
}
