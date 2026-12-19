import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { buildReceiptEscPos, buildReceiptLines } from "@trans-chavez/shared";
import type { ReceiptData } from "@trans-chavez/shared";
import {
  BUILTIN_PRINTER,
  forgetPrinter,
  getSavedPrinter,
  printBytes,
  savePrinter,
  scanPrinters,
} from "../lib/printer";
import type { FoundPrinter } from "../lib/printer";
import { hasBuiltInPrinter } from "../lib/iposPrinter";

/**
 * Ticket recién cobrado: vista previa, impresión y selección de impresora.
 * Imprime automáticamente si ya hay una impresora guardada.
 */
export function ReceiptView({ data, onDone }: { data: ReceiptData; onDone: () => void }) {
  const [printer, setPrinter] = useState<FoundPrinter | null>(null);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printed, setPrinted] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<FoundPrinter[]>([]);
  const [picking, setPicking] = useState(false);
  const [builtIn, setBuiltIn] = useState(false);

  async function print() {
    setPrinting(true);
    setError(null);
    try {
      await printBytes(buildReceiptEscPos(data), buildReceiptLines(data));
      setPrinted(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "NO_PRINTER") setPicking(true);
      else setError(msg || "No se pudo imprimir.");
    } finally {
      setPrinting(false);
    }
  }

  useEffect(() => {
    (async () => {
      setBuiltIn(await hasBuiltInPrinter());
      const saved = await getSavedPrinter();
      setPrinter(saved);
      if (saved) void print();
      else setPicking(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function search() {
    setScanning(true);
    setFound([]);
    setError(null);
    try {
      await scanPrinters((p) => setFound((list) => [...list, p]));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al buscar.");
    } finally {
      setScanning(false);
    }
  }

  async function choose(p: FoundPrinter) {
    await savePrinter(p);
    setPrinter(p);
    setPicking(false);
    void print();
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.banner}>
        <Text style={styles.bannerCheck}>✓</Text>
        <Text style={styles.bannerTitle}>Boleto vendido</Text>
        <Text style={styles.bannerNumber}>{data.ticketNumber}</Text>
      </View>

      <View style={styles.paper}>
        <Text style={styles.paperText}>{buildReceiptLines(data).join("\n")}</Text>
      </View>

      {printed && <Text style={styles.ok}>✓ Impreso</Text>}
      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.primary} onPress={onDone}>
        <Text style={styles.primaryText}>Cobrar otro boleto</Text>
      </Pressable>

      <Pressable
        style={[styles.secondary, printing && styles.disabled]}
        onPress={print}
        disabled={printing || !printer}
      >
        {printing ? (
          <ActivityIndicator color="#0e2a47" />
        ) : (
          <Text style={styles.secondaryText}>{printed ? "Reimprimir" : "Imprimir"}</Text>
        )}
      </Pressable>

      <View style={styles.printerBox}>
        <Text style={styles.label}>
          Impresora: {printer ? printer.name : "ninguna configurada"}
        </Text>
        {!picking ? (
          <Pressable onPress={() => setPicking(true)}>
            <Text style={styles.link}>Cambiar impresora</Text>
          </Pressable>
        ) : (
          <View>
            {builtIn && (
              <Pressable
                style={styles.secondary}
                onPress={async () => {
                  await forgetPrinter(); // sin impresora guardada se usa la integrada
                  setPrinter(BUILTIN_PRINTER);
                  setPicking(false);
                  void print();
                }}
              >
                <Text style={styles.secondaryText}>Usar impresora integrada</Text>
              </Pressable>
            )}
            <Pressable style={styles.secondary} onPress={search} disabled={scanning}>
              <Text style={styles.secondaryText}>
                {scanning ? "Buscando..." : "Buscar impresoras por Bluetooth"}
              </Text>
            </Pressable>
            {found.map((p) => (
              <Pressable key={p.id} style={styles.device} onPress={() => choose(p)}>
                <Text style={styles.deviceText}>{p.name}</Text>
              </Pressable>
            ))}
            {printer && (
              <Pressable
                onPress={async () => {
                  await forgetPrinter();
                  setPrinter(null);
                }}
              >
                <Text style={styles.link}>Olvidar impresora guardada</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: "#f3f8f7" },
  content: { padding: 20, paddingBottom: 40, gap: 12 },
  banner: {
    backgroundColor: "#10b981",
    borderRadius: 20,
    paddingVertical: 16,
    alignItems: "center",
  },
  bannerCheck: { color: "#fff", fontSize: 28, fontWeight: "800" },
  bannerTitle: { color: "#fff", fontSize: 18, fontWeight: "800", marginTop: 2 },
  bannerNumber: { color: "#ecfdf5", fontSize: 12, marginTop: 2, fontFamily: "Courier" },
  paper: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#dce7e4",
    borderRadius: 16,
    padding: 16,
    alignSelf: "center",
  },
  paperText: { fontFamily: "Courier", fontSize: 12, color: "#0e2a47", lineHeight: 17 },
  ok: { color: "#16a34a", fontWeight: "600", textAlign: "center" },
  error: { color: "#dc2626", textAlign: "center" },
  primary: { backgroundColor: "#0f8a7d", borderRadius: 16, paddingVertical: 16, alignItems: "center" },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  disabled: { opacity: 0.5 },
  secondary: {
    borderWidth: 1,
    borderColor: "#b8ccc8",
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  secondaryText: { color: "#0e2a47", fontSize: 15, fontWeight: "600" },
  printerBox: { marginTop: 12, gap: 8 },
  label: { fontSize: 13, color: "#5b6b7b" },
  link: { color: "#0f8a7d", fontSize: 14, marginTop: 6 },
  device: { padding: 12, borderBottomWidth: 1, borderBottomColor: "#dce7e4", backgroundColor: "#fff" },
  deviceText: { fontSize: 15, color: "#0e2a47" },
});
