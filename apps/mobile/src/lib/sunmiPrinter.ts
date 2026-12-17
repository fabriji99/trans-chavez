import { Platform } from "react-native";
import { toBase64 } from "./printer";

/**
 * Impresora térmica integrada de los POS SUNMI (P3H, V2, etc.).
 * Usa la librería nativa de SUNMI; en un teléfono normal no existe y se ignora.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SunmiModule = any;

let cached: SunmiModule | null | undefined;

function loadModule(): SunmiModule | null {
  if (Platform.OS !== "android") return null;
  if (cached !== undefined) return cached;
  try {
    // require dentro de try: si la librería no está instalada, la app sigue funcionando
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require("@es-webdev/react-native-sunmi-printer");
    cached = m?.default ?? m ?? null;
  } catch {
    cached = null;
  }
  return cached ?? null;
}

let detected: Promise<boolean> | null = null;

/** ¿Este equipo tiene la impresora integrada de SUNMI? (se comprueba una sola vez) */
export function hasBuiltInPrinter(): Promise<boolean> {
  detected ??= (async () => {
    const m = loadModule();
    if (!m) return false;
    try {
      await m.printerInit();
      return true;
    } catch {
      return false;
    }
  })();
  return detected;
}

/** Imprime en la impresora integrada. Usa los bytes ESC/POS; si fallan, imprime el texto línea por línea. */
export async function printBuiltIn(bytes: Uint8Array, lines?: string[]): Promise<void> {
  const m = loadModule();
  if (!m) throw new Error("Este equipo no tiene la impresora integrada SUNMI.");
  try {
    await m.printerInit();
    try {
      await m.sendRAWData(toBase64(bytes));
    } catch (rawError) {
      if (!lines) throw rawError;
      await m.printerInit();
      for (const l of lines) await m.printerText(`${l}\n`);
      await m.lineWrap(4);
    }
  } catch {
    throw new Error("No se pudo imprimir en la impresora integrada. Revisa que tenga papel y la tapa cerrada.");
  }
}
