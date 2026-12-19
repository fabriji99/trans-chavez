import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { toBase64 } from "./printer";

/**
 * Impresora térmica integrada de los POS "iPos" (Q3P y similares).
 * Usa el módulo nativo local `ipos-printer`; en un teléfono normal no existe
 * el servicio y todo se ignora sin errores.
 */

interface IposModule {
  isAvailable(): Promise<boolean>;
  printRaw(base64: string): Promise<string>;
  printReceipt(title: string, lines: string[]): Promise<string>;
}

let cached: IposModule | null | undefined;

function loadModule(): IposModule | null {
  if (Platform.OS !== "android") return null;
  if (cached !== undefined) return cached;
  try {
    cached = requireOptionalNativeModule<IposModule>("IposPrinter") ?? null;
  } catch {
    cached = null;
  }
  return cached;
}

let detected: Promise<boolean> | null = null;

/** ¿Este equipo tiene la impresora integrada? (se comprueba una sola vez) */
export function hasBuiltInPrinter(): Promise<boolean> {
  detected ??= (async () => {
    const m = loadModule();
    if (!m) return false;
    try {
      return await m.isAvailable();
    } catch {
      return false;
    }
  })();
  return detected;
}

function explain(result: string): string {
  if (result === "no_paper") return "La impresora no tiene papel.";
  if (result === "no_service") return "No se encontró la impresora integrada de este equipo.";
  return `No se pudo imprimir en la impresora integrada (${result}). Revisa el papel y la tapa.`;
}

/**
 * Imprime en la impresora integrada. Con `lines` usa las funciones de texto del propio servicio
 * (rápido y compatible); sin ellas envía los bytes ESC/POS tal cual.
 */
export async function printBuiltIn(bytes: Uint8Array, lines?: string[]): Promise<void> {
  const m = loadModule();
  if (!m) throw new Error("Este equipo no tiene la impresora integrada.");
  const result =
    lines && lines.length > 0
      ? await m.printReceipt(lines[0].trim(), lines.slice(1))
      : await m.printRaw(toBase64(bytes));
  if (result !== "ok") throw new Error(explain(result));
}
