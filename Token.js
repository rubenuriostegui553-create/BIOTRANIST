import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

// Código de verificación de 4 dígitos para el prototipo.
// Se incluye dentro del QR en el campo "codigoVerificacion"; no se escribe en
// Firestore. La app del estudiante lo recibe al escanear el QR.
export const generarToken = () =>
  String(Math.floor(Math.random() * 10000)).padStart(4, "0");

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
 * Mantiene un código de verificación de 4 dígitos vigente durante todo el día.
 *
 * El estado vive en App.js (a través de este hook), así que el código NO cambia
 * cuando el usuario navega entre pantallas. Solo se renueva a la medianoche,
 * al volver a la app después de esa hora, o cuando se llama a `renovar()`.
 */
export function useTokenDiario() {
  const expiraEn = useRef(0);

  const [token, setToken] = useState(() => {
    expiraEn.current = Date.now() + msHastaMedianoche();
    return generarToken();
  });

  const renovar = useCallback(() => {
    expiraEn.current = Date.now() + msHastaMedianoche();
    setToken(generarToken());
  }, []);

  // Renovación automática a la medianoche.
  useEffect(() => {
    const restante = expiraEn.current - Date.now();
    const timer = setTimeout(renovar, Math.max(restante, 0));

    return () => clearTimeout(timer);
  }, [token, renovar]);

  // Si el teléfono estuvo en segundo plano y ya pasó la medianoche,
  // se renueva al volver a la app.
  useEffect(() => {
    const suscripcion = AppState.addEventListener("change", (estado) => {
      if (estado === "active" && Date.now() >= expiraEn.current) {
        renovar();
      }
    });

    return () => suscripcion.remove();
  }, [renovar]);

  return { token, renovar };
}
