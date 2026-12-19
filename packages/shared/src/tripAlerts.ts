import type { Trip } from "./types";

/** Minutos que un viaje puede estar en curso antes de marcarse como alerta. */
export const TRIP_OPEN_ALERT_MINUTES = 45;

/** Minutos que lleva abierto un viaje en curso (null si ya está finalizado). */
export function minutesOpen(
  trip: Pick<Trip, "status" | "started_at" | "departure_at">,
  now: Date = new Date(),
): number | null {
  if (trip.status !== "in_progress") return null;
  const start = new Date(trip.started_at ?? trip.departure_at).getTime();
  return Math.max(0, Math.floor((now.getTime() - start) / 60_000));
}

export function isTripOverdue(
  trip: Pick<Trip, "status" | "started_at" | "departure_at">,
  now: Date = new Date(),
): boolean {
  const minutes = minutesOpen(trip, now);
  return minutes !== null && minutes > TRIP_OPEN_ALERT_MINUTES;
}

type TripTimes = Pick<Trip, "status" | "started_at" | "departure_at" | "ended_at">;

/**
 * Duración del viaje en minutos: en los finalizados va de la hora real de inicio
 * al cierre; en los abiertos, hasta ahora. null si no hay hora de cierre.
 */
export function tripDurationMinutes(trip: TripTimes, now: Date = new Date()): number | null {
  const start = new Date(trip.started_at ?? trip.departure_at).getTime();
  let end: number;
  if (trip.status === "completed") {
    if (!trip.ended_at) return null;
    end = new Date(trip.ended_at).getTime();
  } else {
    end = now.getTime();
  }
  return Math.max(0, Math.floor((end - start) / 60_000));
}

/** ¿El viaje (abierto o finalizado) duró más del límite de alerta? */
export function isTripLong(trip: TripTimes, now: Date = new Date()): boolean {
  const minutes = tripDurationMinutes(trip, now);
  return minutes !== null && minutes > TRIP_OPEN_ALERT_MINUTES;
}

/** "45 min" o "1 h 12 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}
