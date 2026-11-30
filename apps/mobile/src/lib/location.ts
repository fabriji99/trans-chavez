import * as Location from "expo-location";

export interface TicketLocation {
  lat: number;
  lng: number;
  accuracy: number | null;
}

const MAX_WAIT_MS = 3000;
let asked = false;

/** Pide el permiso de ubicación (una vez por sesión). Devuelve si está concedido. */
export async function ensureLocationPermission(): Promise<boolean> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.granted) return true;
    if (asked || !current.canAskAgain) return false;
    asked = true;
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Ubicación al emitir un boleto. Nunca bloquea el cobro: si no hay permiso, GPS o
 * respuesta en 3 s, usa la última posición conocida (si es reciente) o devuelve null.
 */
export async function getTicketLocation(): Promise<TicketLocation | null> {
  try {
    if (!(await ensureLocationPermission())) return null;

    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), MAX_WAIT_MS)),
    ]);
    const pos =
      fresh ?? (await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000 }));
    if (!pos) return null;
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
    };
  } catch {
    return null;
  }
}
