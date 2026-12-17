import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import type { Session } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./src/lib/supabase";
import {
  getLocalTrips,
  getReference,
  refreshReference,
  startAutoSync,
  syncPending,
} from "./src/lib/offline";
import { confirmAction } from "./src/lib/dialogs";
import { LoginScreen } from "./src/screens/LoginScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { TicketScreen } from "./src/screens/TicketScreen";
import { StartTripScreen } from "./src/screens/StartTripScreen";
import { TripDetailScreen } from "./src/screens/TripDetailScreen";
import type { Profile, Route, Trip } from "@trans-chavez/shared";

type Screen =
  | { name: "home" }
  | { name: "start" }
  | { name: "ticket"; trip: Trip; route: Route }
  | { name: "detail"; trip: Trip; route: Route; backTo: "home" | "ticket" };

const PROFILE_KEY = "profile:last";

async function readCachedProfile(): Promise<Profile | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  // Márgenes reales de la pantalla: barra de estado arriba y botones de Android abajo
  const insets = useSafeAreaInsets();

  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [screen, setScreen] = useState<Screen>({ name: "home" });

  // Sin señal al abrir la app: se entra con el último perfil guardado y se sincroniza después
  const userIdRef = useRef<string | null>(null);
  const [offlineProfile, setOfflineProfile] = useState<Profile | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.auth.getSession();
      userIdRef.current = data.session?.user.id ?? null;
      setSession(data.session);
      if (!data.session && error) {
        setOfflineProfile(await readCachedProfile());
      }
      setInitializing(false);
    })();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        // Solo se vuelve al inicio al entrar o salir; renovar el token en carretera no debe sacar al cobrador de su viaje
        if (userIdRef.current !== (newSession?.user.id ?? null)) setScreen({ name: "home" });
        userIdRef.current = newSession?.user.id ?? null;
        setSession(newSession);
        if (newSession) setOfflineProfile(null);
      },
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      return;
    }
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();
      if (data) {
        setProfile(data as Profile);
        AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(data)).catch(() => {});
        return;
      }
      const cached = await readCachedProfile();
      setProfile(cached?.id === session.user.id ? cached : null);
    })();
  }, [session]);

  const activeProfile = profile ?? offlineProfile;

  useEffect(() => {
    if (!activeProfile) return;
    void refreshReference();
    return startAutoSync(activeProfile.id, activeProfile.code);
  }, [activeProfile?.id, activeProfile?.code]);

  // Botón "atrás" del teléfono: con un viaje abierto no deja salir de la app;
  // en las demás pantallas regresa a la anterior en vez de cerrar la app.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      switch (screen.name) {
        case "ticket":
          return true; // viaje abierto: hay que finalizarlo para salir
        case "detail":
          setScreen(
            screen.backTo === "ticket"
              ? { name: "ticket", trip: screen.trip, route: screen.route }
              : { name: "home" },
          );
          return true;
        case "start":
          setScreen({ name: "home" });
          return true;
        default:
          return false;
      }
    });
    return () => sub.remove();
  }, [screen]);

  // Si la app se cierra o se reinicia con un viaje abierto, vuelve directo a ese viaje
  const resumedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!activeProfile || resumedFor.current === activeProfile.id) return;
    resumedFor.current = activeProfile.id;
    (async () => {
      const open = (await getLocalTrips(activeProfile.id)).find(
        (lt) => lt.trip.status === "in_progress",
      );
      if (!open) return;
      const ref = (await getReference()) ?? (await refreshReference());
      const route = ref?.routes.find((r) => r.id === open.trip.route_id);
      if (route) setScreen({ name: "ticket", trip: open.trip, route });
    })();
  }, [activeProfile?.id]);

  async function handleLogout() {
    if (activeProfile) {
      void syncPending(activeProfile.id);
      const pending = (await getLocalTrips(activeProfile.id)).some((lt) => lt.rev > lt.syncedRev);
      if (pending) {
        const ok = await confirmAction(
          "Hay viajes sin sincronizar",
          "Si sales ahora, los viajes guardados en este teléfono no se enviarán hasta que vuelvas a entrar con señal. ¿Salir de todos modos?",
          "Salir",
        );
        if (!ok) return;
      }
    }
    await AsyncStorage.removeItem(PROFILE_KEY).catch(() => {});
    resumedFor.current = null;
    setOfflineProfile(null);
    setProfile(null);
    await supabase.auth.signOut();
  }

  if (initializing) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session && !offlineProfile) {
    return <LoginScreen />;
  }

  if (!activeProfile) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (activeProfile.role !== "cobrador") {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          Esta cuenta no tiene permiso de cobrador.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="dark" />
      {screen.name === "home" && (
        <HomeScreen
          profile={activeProfile}
          onOpenTrip={(trip, route) => setScreen({ name: "ticket", trip, route })}
          onViewTrip={(trip, route) =>
            setScreen({ name: "detail", trip, route, backTo: "home" })
          }
          onStartTrip={() => setScreen({ name: "start" })}
          onLogout={handleLogout}
        />
      )}
      {screen.name === "start" && (
        <StartTripScreen
          profile={activeProfile}
          onBack={() => setScreen({ name: "home" })}
          onStarted={(trip, route) => setScreen({ name: "ticket", trip, route })}
        />
      )}
      {screen.name === "ticket" && (
        <TicketScreen
          trip={screen.trip}
          route={screen.route}
          profile={activeProfile}
          onBack={() => setScreen({ name: "home" })}
          onViewTickets={() =>
            setScreen({ name: "detail", trip: screen.trip, route: screen.route, backTo: "ticket" })
          }
        />
      )}
      {screen.name === "detail" && (
        <TripDetailScreen
          trip={screen.trip}
          route={screen.route}
          userId={activeProfile.id}
          onBack={() =>
            setScreen(
              screen.backTo === "ticket"
                ? { name: "ticket", trip: screen.trip, route: screen.route }
                : { name: "home" },
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // El padding (barra de estado y botones de Android) se calcula con los márgenes del equipo
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  errorText: { textAlign: "center", color: "#dc2626", fontSize: 15 },
});
