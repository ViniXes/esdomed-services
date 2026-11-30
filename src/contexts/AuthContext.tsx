"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from "firebase/auth";
import { doc, getDoc } from "@/lib/firestoreMeter";
import { auth, db } from "@/lib/firebase";
import { UserProfile } from "@/types";
import { reautenticar } from "@/lib/segundoFactor";

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  /** Con la verificación en 2 pasos activa pide también el código (si falta, lanza `esdomed/requiere-codigo`). */
  changePassword: (currentPassword: string, newPassword: string, codigo?: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Aplica en memoria un cambio ya guardado del propio perfil (foto, correo…). */
  actualizarPerfilLocal: (cambios: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        // Las sesiones ANÓNIMAS (formulario público de transporte) no tienen
        // perfil; y si las reglas negaran la lectura, no debe colgar la carga.
        try {
          const snap = await getDoc(doc(db, "usuarios", firebaseUser.uid));
          const data = snap.exists() ? snap.data() : null;
          // Usuario dado de baja: la cuenta ya está deshabilitada en Auth, pero
          // una sesión abierta antes de la baja sigue viva hasta que expire su
          // token. Se cierra aquí y /login muestra el aviso.
          if (data?.activo === false) {
            try { sessionStorage.setItem("esdomed:session_expired", "baja"); } catch { /* noop */ }
            setProfile(null);
            setLoading(false);
            await signOut(auth);
            return;
          }
          setProfile(data ? { uid: firebaseUser.uid, ...data } as UserProfile : null);
        } catch {
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Correo de inicio de sesión: el de Auth manda. Cuando la persona confirma
  // un correo nuevo desde Mi perfil (verifyBeforeUpdateEmail), Auth cambia y el
  // documento usuarios/{uid} queda con el anterior; el servidor lo iguala. Una
  // sola vez por sesión y solo si difieren (0 llamadas en el caso normal).
  const correoSincronizado = useRef<string | null>(null);
  useEffect(() => {
    if (!user || user.isAnonymous || !user.email || !profile) return;
    const deAuth = user.email.trim().toLowerCase();
    if (deAuth === String(profile.email ?? "").trim().toLowerCase()) return;
    if (correoSincronizado.current === user.uid) return;
    correoSincronizado.current = user.uid;
    void (async () => {
      try {
        const res = await fetch("/api/cuenta/sincronizar-correo", {
          method: "POST",
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        });
        if (!res.ok) return;
        const { email } = (await res.json()) as { email?: string };
        if (email) setProfile((p) => (p && p.uid === user.uid ? { ...p, email } : p));
      } catch { /* se reintenta en la próxima sesión */ }
    })();
  }, [user, profile]);

  const actualizarPerfilLocal = useCallback((cambios: Partial<UserProfile>) => {
    setProfile((p) => (p ? { ...p, ...cambios } : p));
  }, []);

  // Cierre de sesión por inactividad (2 horas). La última actividad se comparte
  // entre pestañas vía localStorage: si otra pestaña sigue activa, una pestaña en
  // segundo plano no cierra la sesión. Al expirar, deja una marca para que /login
  // muestre el aviso y luego hace signOut.
  // La cuenta de una pantalla de llamados (pantalla_ce) no se cierra: nadie
  // toca la TV y solo puede leer los llamados del día.
  const sinCierrePorInactividad = profile?.role === "pantalla_ce";
  useEffect(() => {
    if (!user || sinCierrePorInactividad) return;

    const LIMITE_MS = 2 * 60 * 60 * 1000; // 2 horas
    const KEY_ACTIVIDAD = "esdomed:last_activity";
    let timeoutId: number;
    let ultimaEscritura = 0;

    const ahora = () => Date.now();
    const leerUltima = () => {
      const v = Number(localStorage.getItem(KEY_ACTIVIDAD));
      return Number.isFinite(v) && v > 0 ? v : ahora();
    };

    const cerrarPorInactividad = async () => {
      try { sessionStorage.setItem("esdomed:session_expired", "inactividad"); } catch { /* noop */ }
      await signOut(auth);
    };

    const programar = () => {
      window.clearTimeout(timeoutId);
      const restante = LIMITE_MS - (ahora() - leerUltima());
      if (restante <= 0) { void cerrarPorInactividad(); return; }
      timeoutId = window.setTimeout(() => {
        // Revalidar contra la última actividad (pudo actualizarse en otra pestaña).
        if (ahora() - leerUltima() >= LIMITE_MS) void cerrarPorInactividad();
        else programar();
      }, restante);
    };

    const registrarActividad = () => {
      const t = ahora();
      if (t - ultimaEscritura < 30_000) return; // throttle: a lo sumo 1 escritura/30 s
      ultimaEscritura = t;
      try { localStorage.setItem(KEY_ACTIVIDAD, String(t)); } catch { /* noop */ }
      programar();
    };

    const eventos: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    eventos.forEach(e => window.addEventListener(e, registrarActividad, { passive: true }));

    // Inicializar marca y temporizador.
    ultimaEscritura = ahora();
    try { localStorage.setItem(KEY_ACTIVIDAD, String(ultimaEscritura)); } catch { /* noop */ }
    programar();

    return () => {
      window.clearTimeout(timeoutId);
      eventos.forEach(e => window.removeEventListener(e, registrarActividad));
    };
  }, [user, sinCierrePorInactividad]);

  // Acepta correo (lleva "@") o username. Si es username, lo traduce a correo en el
  // servidor antes de autenticar. Cualquier fallo se reporta como credenciales
  // incorrectas para no filtrar qué usuarios existen.
  const login = async (identifier: string, password: string) => {
    const id = identifier.trim();
    let email = id;
    if (id && !id.includes("@")) {
      const res = await fetch("/api/auth/resolve-username", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: id }),
      });
      if (!res.ok) throw new Error("Credenciales incorrectas");
      email = (await res.json()).email;
    }
    await signInWithEmailAndPassword(auth, email, password);
  };

  const changePassword = async (currentPassword: string, newPassword: string, codigo?: string) => {
    if (!user?.email) throw new Error("No se pudo validar tu sesion.");
    await reautenticar(auth, user, currentPassword, codigo);
    await updatePassword(user, newPassword);
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, login, changePassword, logout, actualizarPerfilLocal }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
