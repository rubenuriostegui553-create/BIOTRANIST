// Utilidades para generar y mantener el código de verificación diario (4 dígitos).
// Se usa en la app del chofer para mostrar un código dentro del QR.
// Importante: usa crypto seguro (no Math.random).

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { getRandomValues as expoGetRandomValues } from "expo-crypto";

// Obtiene valores aleatorios seguros según plataforma:
// - Web: globalThis.crypto.getRandomValues
// - Android/iOS (Expo): expo-crypto getRandomValues
const obtenerRandomValues = (buf) => {
  if (globalThis.crypto?.getRandomValues) {
    return globalThis.crypto.getRandomValues(buf);
  }
  if (typeof expoGetRandomValues === "function") {
    return expoGetRandomValues(buf);
  }
  return null;
};

// Genera un token numérico de 4 dígitos (0000-9999) usando crypto seguro.
export const generarToken = () => {
  const buf = new Uint16Array(1);
  const filled = obtenerRandomValues(buf);
  if (!filled) {
    throw new Error("Crypto seguro no disponible en este dispositivo.");
  }
  return String(buf[0] % 10000).padStart(4, "0");
};

// Versión segura que no lanza excepción hacia la UI; devuelve {token,error}.
export const generarTokenSeguro = () => {
  try {
    return { token: generarToken(), error: null };
  } catch (e) {
    return { token: null, error: e?.message || "No se pudo generar el código de verificación." };
  }
};

// Calcula milisegundos restantes hasta la próxima medianoche local.
export const msHastaMedianoche = () => {
  const ahora = new Date();
  const manana = new Date(
    ahora.getFullYear(),
    ahora.getMonth(),
    ahora.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return manana.getTime() - ahora.getTime();
};

/**
 * Hook: mantiene un código de verificación vigente durante el día.
 * - No cambia al navegar entre pantallas (estado vive en App).
 * - Se renueva a medianoche o al volver a la app si ya expiró.
 * - `renovar()` permite forzar regeneración manual.
 */
export function useTokenDiario() {
  // Timestamp (ms) en el que expira el token actual.
  const expiraEn = useRef(0);

  // Estado inicial: genera token al montar.
  const [estado, setEstado] = useState(() => {
    const res = generarTokenSeguro();
    return { token: res.token, errorToken: res.error };
  });

  const { token, errorToken } = estado;

  // Regenera token y calcula nueva expiración (medianoche).
  const renovar = useCallback(() => {
    const res = generarTokenSeguro();
    expiraEn.current = Date.now() + msHastaMedianoche();
    if (res.token) {
      setEstado({ token: res.token, errorToken: null });
    } else {
      // Si falla la generación, conserva token previo y guarda error.
      setEstado((prev) => ({
        ...prev,
        errorToken: res.error || "No se pudo generar el código de verificación.",
      }));
    }
    return res.token;
  }, []);

  // Programa renovación automática cuando llegue la medianoche.
  useEffect(() => {
    if (expiraEn.current === 0) expiraEn.current = Date.now() + msHastaMedianoche();
    const restante = expiraEn.current - Date.now();
    const timer = setTimeout(renovar, Math.max(restante, 0));

    return () => clearTimeout(timer);
  }, [token, renovar]);

  // Si la app vuelve a primer plano y el token ya expiró, lo renueva.
  useEffect(() => {
    const suscripcion = AppState.addEventListener("change", (estado) => {
      if (estado === "active" && Date.now() >= expiraEn.current) {
        renovar();
      }
    });

    return () => suscripcion.remove();
  }, [renovar]);

  // API del hook para la UI.
  return { token, renovar, errorToken };
}
