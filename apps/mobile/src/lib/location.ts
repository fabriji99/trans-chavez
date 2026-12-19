import * as Location from "expo-location";

export interface TicketLocation {
  lat: number;
  lng: number;
  accuracy: number | null;
}

const MAX_WAIT_MS = 4000;
// Una posición del seguimiento sirve si tiene menos de 5 minutos
const MAX_AGE_MS = 5 * 60 * 1000;
let asked = false;
let watch: Location.LocationSubscription | null = null;
let latest: Location.LocationObject | null = null;

/** Pide el permiso de ubicación. Si ya fue negado una vez, vuelve a intentarlo cuando el sistema lo permite. */
export async function ensureLocationPermission(): Promise<boolean> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    if (asked) return false;
    asked = true;
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Mantiene el GPS encendido mientras se cobran boletos, para tener ya una posición lista al cobrar. */
export async function startLocationTracking(): Promise<void> {
  try {
    if (watch) return;
    if (!(await ensureLocationPermission())) return;
    try {
      await Location.enableNetworkProviderAsync();
    } catch {
      // opcional: solo mejora la precisión en interiores
    }
    watch = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 5000, distanceInterval: 0 },
      (pos) => {
        latest = pos;
      },
    );
  } catch {
    watch = null;
  }
}

export function stopLocationTracking(): void {
  watch?.remove();
  watch = null;
}

function toTicketLocation(pos: Location.LocationObject): TicketLocation {
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: pos.coords.accuracy ?? null,
  };
}

/**
 * Ubicación al emitir un boleto. Nunca bloquea el cobro: usa la última posición del
 * seguimiento, o pide una nueva (máx. 4 s), o la última conocida del sistema.
 */
export async function getTicketLocation(): Promise<TicketLocation | null> {
  try {
    if (!(await ensureLocationPermission())) return null;

    if (latest && Date.now() - latest.timestamp < 60 * 1000) return toTicketLocation(latest);

    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), MAX_WAIT_MS)),
    ]);
    if (fresh) return toTicketLocation(fresh);

    if (latest && Date.now() - latest.timestamp < MAX_AGE_MS) return toTicketLocation(latest);
    const last = await Location.getLastKnownPositionAsync({ maxAge: MAX_AGE_MS });
    return last ? toTicketLocation(last) : null;
  } catch {
    return null;
  }
}
