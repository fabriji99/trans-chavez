"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../supabase/server";
import { usernameToEmail } from "@trans-chavez/shared";

export interface AuthFormState {
  error?: string;
}

export async function signIn(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    return { error: "Usuario y contraseña son requeridos." };
  }

  const supabase = await createSupabaseServerClient();
  // Solo se entra con el usuario creado en el panel; el correo interno no se expone
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(username),
    password,
  });

  if (error) {
    // No todo fallo es una contraseña mala: distinguirlo evita confundir al usuario
    if (error.status === 429) {
      return { error: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo." };
    }
    if (error.code === "invalid_credentials" || error.status === 400) {
      return { error: "Credenciales inválidas." };
    }
    return { error: "No se pudo conectar con el servidor. Intenta de nuevo en unos minutos." };
  }

  // Una sola sesión por usuario: cierra la que estuviera abierta en otro dispositivo
  await supabase.rpc("claim_single_session");

  redirect("/");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
