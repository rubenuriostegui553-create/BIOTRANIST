// Servicio de GPS en primer plano para la app del chofer.
// - Pide permisos de ubicación
// - Lee ubicación actual
// - Envía ubicación a Firestore (flotilla_global_v2)
// - Expone helpers para iniciar/detener seguimiento

import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { doc, setDoc } from "firebase/firestore";

import { db } from "../config/Firebase";
import { nombreDeRuta, nombreDeUnidad, ADMIN_EMAIL } from "../config/Config";

const INTERVALO_MS = 5000; // El manual pide una actualización cada 5 segundos.
export const TAREA_GPS = "biotransit-gps-unidad";

// La tarea de segundo plano se ejecuta fuera de React, así que el turno activo
// se guarda en el módulo. También sirve para avisar a la pantalla del chofer.
let turnoActivo = null;
let avisarEnvio = null;
let avisarError = null;
let generacion = 0;
let generacionTarea = 0;

/**
 * Escribe en Firestore el esquema del panel web:
 * flotilla_global_v2/{unidad}
 */
async function publicarUbicacion(turno, coords) {
  const lat = Number(coords.latitude);
  const lng = Number(coords.longitude);
  const now = Date.now();

  try {
    await setDoc(
      doc(db, 'flotilla_global_v2', turno.unidad),
      {
        placa: turno.unidad,
        unidad: nombreDeUnidad(turno.unidad),
        chofer: turno?.chofer || '',
        estado: 'En movimiento',
        coordenadas: { lat, lng },
        lat,
        lng,
        rutaActual: nombreDeRuta(turno.ruta),
        ruta: nombreDeRuta(turno.ruta),
        correoTransporte: turno.correoTransporte || ADMIN_EMAIL,
        empresaTransporte: turno.empresaTransporte || turno.empresa || turno.nombreEmpresa || 'Sindicato Alianza',
        timestamp: now,
        ultimaActualizacion: now,
      },
      { merge: true }
    );
  } catch (e) {
    console.log('No se pudo actualizar flotilla_global_v2 desde GPS', e);
    throw e; // no informar envío exitoso si Firebase rechazó la escritura
  }
}

async function ejecutarTareaGps({ data, error }) {
  if (error) {
    avisarError?.(error.message || "Error del GPS en segundo plano");
    return;
  }

  if (!turnoActivo) return;

  const ubicaciones = data?.locations ?? [];
  const ultima = ubicaciones[ubicaciones.length - 1];
  if (!ultima) return;

  try {
    await publicarUbicacion(turnoActivo, ultima.coords);
    avisarEnvio?.(Date.now());
  } catch (e) {
    avisarError?.(e?.message || "No se pudo enviar el GPS a Firebase");
  }
}

// TaskManager.defineTask debe ejecutarse al cargar el bundle, no dentro de un
// componente, para que Android/iOS puedan despertar la tarea en segundo plano.
if (!TaskManager.isTaskDefined(TAREA_GPS)) {
  TaskManager.defineTask(TAREA_GPS, ejecutarTareaGps);
}

/**
 * Empieza a mandar la ubicación de la unidad a Firestore.
 *
 *   turno = { unidad: "unidad_05", ruta: "centro" }
 *   eventos = {
 *     onEnvio(ms),       // se llama después de cada escritura exitosa
 *     onError(mensaje),  // permiso denegado o fallo de Firestore/GPS
 *     onModo(modo),      // "segundo_plano" o "primer_plano"
 *   }
 *
 * Regresa una función para detener el envío y marcar la unidad como
 * "Fuera de servicio".
 *
 * En un development build con permiso "Always" la tarea sigue enviando con la
 * app minimizada. Si el segundo plano no está disponible (Expo Go, web o
 * permiso denegado), se usa un intervalo en primer plano para no dejar de
 * transmitir mientras la app está abierta.
 */
export async function iniciarGPS(turno, eventos = {}) {
  const { onEnvio, onError, onModo } = eventos;
  const miGeneracion = ++generacion;

  turnoActivo = turno;
  avisarEnvio = onEnvio ?? null;
  avisarError = onError ?? null;

  let activo = true;
  let intervalo = null;
  let tareaIniciada = false;
  let detenido = false;

  const publicarActual = async () => {
    if (!activo) return;

    try {
      const posicion = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });
      if (!activo) return;

      await publicarUbicacion(turno, posicion.coords);
      onEnvio?.(Date.now());
    } catch (e) {
      onError?.(e?.message || "No se pudo leer GPS o enviar ubicación a Firebase");
    }
  };

  const permiso = await Location.requestForegroundPermissionsAsync();
  if (permiso.status !== "granted") {
    if (miGeneracion === generacion) {
      turnoActivo = null;
      avisarEnvio = null;
      avisarError = null;
      onError?.("Permiso de ubicación denegado");
    }
    return () => {};
  }

  // Si mientras pedíamos permisos ya empezó otro turno, este intento se aborta
  // antes de tocar la tarea compartida.
  if (miGeneracion !== generacion) return () => {};

  // Si quedó una tarea de un turno anterior, la detenemos antes de empezar.
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TAREA_GPS)) {
      await Location.stopLocationUpdatesAsync(TAREA_GPS);
    }
  } catch {
    // La tarea puede no existir todavía.
  }

  // La parada anterior también es asíncrona; volvemos a comprobar.
  if (miGeneracion !== generacion) return () => {};

  // Intento de segundo plano. No es un error si no está disponible: el envío
  // en primer plano sigue funcionando.
  try {
    const disponible = await TaskManager.isAvailableAsync();

    if (disponible) {
      const permisoFondo = await Location.requestBackgroundPermissionsAsync();

      if (miGeneracion !== generacion) return () => {};

      if (permisoFondo.status === "granted") {
        await Location.startLocationUpdatesAsync(TAREA_GPS, {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: INTERVALO_MS,
          distanceInterval: 0,
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
          foregroundService: {
            notificationTitle: "BioTransit",
            notificationBody: `Compartiendo ubicación de ${turno.unidad}`,
            notificationColor: "#00C853",
          },
        });

        tareaIniciada = true;
        generacionTarea = miGeneracion;
        onModo?.("segundo_plano");
      } else {
        onModo?.("primer_plano");
      }
    } else {
      onModo?.("primer_plano");
    }
  } catch {
    tareaIniciada = false;
    onModo?.("primer_plano");
  }

  if (miGeneracion !== generacion) {
    if (tareaIniciada && generacionTarea === miGeneracion) {
      generacionTarea = 0;
      Location.stopLocationUpdatesAsync(TAREA_GPS).catch(() => {});
    }
    return () => {};
  }

  // Primera lectura inmediata para que el panel no espere 5 segundos.
  publicarActual();

  if (!tareaIniciada) {
    intervalo = setInterval(publicarActual, INTERVALO_MS);
  }

  return function detener() {
    if (detenido) return;
    detenido = true;
    activo = false;

    const esTurnoActual = miGeneracion === generacion;
    if (esTurnoActual) {
      turnoActivo = null;
      avisarEnvio = null;
      avisarError = null;
    }

    if (intervalo) {
      clearInterval(intervalo);
      intervalo = null;
    }

    if (tareaIniciada && generacionTarea === miGeneracion) {
      generacionTarea = 0;
      Location.stopLocationUpdatesAsync(TAREA_GPS).catch(() => {});
    }

    if (esTurnoActual) {
      setDoc(
        doc(db, 'flotilla_global_v2', turno.unidad),
        {
          estado: "Fuera de servicio",
          sinConexion: true,
          ultimaActualizacion: Date.now(),
        },
        { merge: true }
      ).catch((e) => {
        console.warn('No se pudo marcar fuera de servicio al terminar turno', e);
        avisarError?.(e?.message || 'No se pudo actualizar Firebase al terminar turno');
      });
    }
  };
}
