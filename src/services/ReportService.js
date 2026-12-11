// Servicio de reportes del chofer.
// Responsabilidades:
// - Normalizar datos de reportes.
// - Guardar reportes en Firestore.
// - Guardar/leer historial local en AsyncStorage.
// - Suscribir reportes del usuario en tiempo real.

import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
// Servicio para crear y leer reportes.
// Guarda reportes en Firestore y también mantiene historial local en AsyncStorage.

import { db } from "../config/Firebase";
import { ADMIN_EMAIL, COLECCION_REPORTES_CHOFERES } from "../config/Config";

/**
 * Servicio universal de reportes para App Usuarios y App Choferes.
 *
 * - categoria "bug" -> únicamente bugs_sistema_global.
 * - categoria "camion_conductor" -> únicamente reportes_choferes_global.
 * - reportes_choferes_global tiene prioridad; no se envía a reportes_{correoEscuela}
 *   ni a colecciones del Dashboard Escolar.
 * - Se incluyen datos dinámicos de escuela y de empresa de transporte.
 */
const generarIdReporte = () => {
  const rnd = new Uint32Array(4);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(rnd);
    return `rep_${Date.now()}_${Array.from(rnd, (n) => n.toString(16)).join("")}`;
  }
  return `rep_${Date.now()}`;
};

const limpiarUndefined = (valor) => {
  if (Array.isArray(valor)) return valor.map(limpiarUndefined);
  if (valor && typeof valor === "object") {
    if (Object.prototype.toString.call(valor) !== "[object Object]") return valor;
    const limpio = {};
    Object.entries(valor).forEach(([k, v]) => {
      if (v !== undefined) limpio[k] = limpiarUndefined(v);
    });
    return limpio;
  }
  return valor;
};

/** Escribe el reporte en varios destinos; si uno falla, no se pierde si otro se guarda. */
const escribirDestinos = async (destinos) => {
  const resultados = await Promise.allSettled(
    destinos.map(({ nombre, datos }) => addDoc(collection(db, nombre), limpiarUndefined(datos)))
  );

  const exitosos = [];
  const errores = [];
  resultados.forEach((resultado, index) => {
    if (resultado.status === "fulfilled") exitosos.push(destinos[index].nombre);
    else errores.push(resultado.reason);
  });

  if (exitosos.length === 0) {
    const primero = errores[0];
    throw primero instanceof Error ? primero : new Error("No se pudo guardar el reporte.");
  }

  if (errores.length) {
    console.warn("Algunos destinos del reporte fallaron:", errores.map((e) => e?.code || e?.message));
  }

  return { destinos: exitosos, errores };
};

const obtenerDoc = async (coleccion, id) => {
  if (!db || !id) return null;
  try {
    const snap = await getDoc(doc(db, coleccion, String(id)));
    return snap.exists() ? (snap.data() || {}) : null;
  } catch (e) {
    console.warn(`No se pudo leer ${coleccion}/${id}`, e?.code || e?.message);
    return null;
  }
};

/** Nombre oficial de la escuela desde config_escuelas/{correoEscuela}. */
const obtenerNombreEscuela = async (correoEscuela, fallback = null) => {
  if (!correoEscuela) return fallback || null;
  const data = await obtenerDoc("config_escuelas", correoEscuela);
  return data?.nombre || data?.nombreEscuela || data?.escuela || fallback || null;
};

/** Busca el camión/unidad en flotilla_global_v2 para enriquecer el reporte. */
const obtenerUnidadFlotilla = async ({ id, placa, unidad, numeroEconomico, numeroUnidad, matricula } = {}) => {
  const candidatos = [id, placa, unidad, numeroEconomico, numeroUnidad, matricula].filter(Boolean);
  for (const candidato of candidatos) {
    const data = await obtenerDoc("flotilla_global_v2", candidato);
    if (data) return data;
  }
  return null;
};

export async function enviarReporte({
  categoria, // "bug" | "camion_conductor" (también se acepta "Bug" para compatibilidad)
  descripcion,
  escuelaEmail, // correoEscuela; dinámico, no usar correo fijo
  usuarioReporta, // { uid, nombre, email, rol, correoEscuela }
  appOrigen, // "app_usuarios" | "app_choferes"
  unidadRelacionada = null, // { id, numeroEconomico, numeroUnidad, placa, matricula, correoTransporte, empresaTransporte }
  conductorRelacionado = null,
  evidenciaUrl = null,
  extra = {},
}) {
  if (!db) throw new Error("No hay conexión a Firebase.");

  const categoriaNormalizada = String(categoria || "").trim();
  const esBug = categoriaNormalizada === "bug" || categoriaNormalizada.toLowerCase() === "bug" || categoriaNormalizada === "Bug";
  const esCamionChofer = categoriaNormalizada === "camion_conductor";

  if (!categoriaNormalizada) throw new Error("Categoría requerida.");
  if (!descripcion?.trim()) throw new Error("Descripción requerida.");
  if (!esBug && categoriaNormalizada !== "camion_conductor") throw new Error("Categoría de reporte no válida.");

  const idReporte = generarIdReporte();
  const correoEscuela = escuelaEmail || usuarioReporta?.correoEscuela || usuarioReporta?.email || extra?.correoEscuela || null;
  const escuelaNombre = await obtenerNombreEscuela(
    correoEscuela,
    extra?.escuela || extra?.nombreEscuela || extra?.escuelaNombre || usuarioReporta?.escuela || null
  );

  const unidadFlotilla = esCamionChofer
    ? await obtenerUnidadFlotilla({ ...(unidadRelacionada || {}), ...(extra || {}) })
    : null;

  const placa =
    unidadFlotilla?.placa ||
    unidadRelacionada?.placa ||
    unidadRelacionada?.matricula ||
    unidadRelacionada?.numeroEconomico ||
    unidadRelacionada?.numeroUnidad ||
    unidadRelacionada?.id ||
    extra?.placa ||
    extra?.unidad ||
    "";

  const unidad =
    unidadRelacionada?.numeroEconomico ||
    unidadRelacionada?.numeroUnidad ||
    unidadFlotilla?.numeroEconomico ||
    unidadFlotilla?.numeroUnidad ||
    unidadFlotilla?.unidad ||
    unidadRelacionada?.id ||
    unidadFlotilla?.placa ||
    placa ||
    "";

  const matricula =
    unidadFlotilla?.matricula ||
    unidadRelacionada?.matricula ||
    unidadRelacionada?.placa ||
    extra?.matricula ||
    extra?.placa ||
    placa ||
    "";

  const correoTransporte =
    unidadFlotilla?.correoTransporte ||
    unidadRelacionada?.correoTransporte ||
    extra?.correoTransporte ||
    ADMIN_EMAIL ||
    null;

  const empresaTransporte =
    unidadFlotilla?.empresaTransporte ||
    unidadFlotilla?.empresa ||
    unidadFlotilla?.nombreEmpresa ||
    unidadRelacionada?.empresaTransporte ||
    unidadRelacionada?.empresa ||
    extra?.empresaTransporte ||
    extra?.empresa ||
    null;

  const ruta =
    unidadFlotilla?.rutaActual ||
    unidadFlotilla?.ruta ||
    unidadRelacionada?.ruta ||
    extra?.ruta ||
    extra?.rutaNombre ||
    "";

  const ahora = new Date();
  const tipo = extra?.tipo || unidadRelacionada?.tipo || conductorRelacionado?.tipo || (esBug ? "Bug en la app" : "Problema con la unidad");

  const base = {
    idReporte,
    reporteId: idReporte,
    categoria: categoriaNormalizada,
    tipo,
    descripcion: descripcion.trim(),
    fecha: ahora.toISOString().slice(0, 10),
    hora: ahora.toTimeString().slice(0, 5),
    timestamp: Date.now(),
    fechaServidor: serverTimestamp(),

    // Escuela dinámica + trazabilidad
    escuela: escuelaNombre,
    correoEscuela,
    correoEscuelaAlumno: correoEscuela,
    nombreEscuela: escuelaNombre,

    usuarioReporta: usuarioReporta || null,
    appOrigen: appOrigen || null,
    origenApp: appOrigen === "app_choferes" ? "App Choferes" : appOrigen || null,

    unidadRelacionada: { ...(unidadRelacionada || {}), ...(unidadFlotilla || {}) },
    matriculaUnidad: matricula || null,
    matricula: matricula || null,
    placa: placa || null,
    unidad: unidad || null,
    ruta: ruta || null,
    conductorRelacionado: conductorRelacionado || null,
    evidenciaUrl: evidenciaUrl || null,
    estado: "En lista",
    resuelta: false,
    ...extra,
  };

  if (esBug) {
    // Bug de la app: únicamente bugs_sistema_global. `matricula` queda disponible
    // para listeners filtrados con where('matricula', '==', matricula).
    const resultado = await escribirDestinos([{ nombre: "bugs_sistema_global", datos: base }]);
    return { ok: true, idReporte, destinos: resultado.destinos };
  }

  // Reporte de camión/chofer: únicamente reportes_choferes_global.
  // Se guarda para que lo vean Super Admin y la empresa dueña del camión
  // filtrando where('correoTransporte', '==', sesionActual).
  const globalBase = {
    ...base,
    categoria: "camion_conductor",
    tipo: extra?.tipo || "Problema con la unidad",
    origenApp: appOrigen === "app_choferes" ? "App Choferes" : appOrigen || null,
    enviadoAChoferes: true,
    rolReporta: usuarioReporta?.rol === "chofer" || appOrigen === "app_choferes" ? "chofer" : null,

    // Datos del último camión tomado / unidad reportada
    correoTransporte,
    empresaTransporte,
    placa,
    ruta,
    estado: "En lista",
    resuelta: false,
    timestamp: Date.now(),
  };

  const resultado = await escribirDestinos([{ nombre: COLECCION_REPORTES_CHOFERES, datos: globalBase }]);
  return { ok: true, idReporte, destinos: resultado.destinos };
}
