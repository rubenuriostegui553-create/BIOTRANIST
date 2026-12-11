import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, doc, getDocs, setDoc, onSnapshot } from "firebase/firestore";
import { COLECCIONES, getRutas, setRutas, COLORES_POR_DEFECTO, ADMIN_EMAIL, col } from "../config/Config";
import { db } from "../config/Firebase";

// Claves de caché local (AsyncStorage) para modo offline.
const CACHE_KEY = "biotransit_rutas_cache_v2";
const CACHE_KEY_COLORES = "biotransit_colores_cache_v1";

// Convierte texto a slug/id simple (minúsculas, guiones).
const slug = (texto = "") =>
  texto
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

// Normaliza una ruta para que siempre tenga la misma forma en la app.
const normalizarRuta = (ruta) => ({
  id: ruta?.id || "",
  nombre: ruta?.nombre || "",
  color: ruta?.color || "Azul",
  activa: ruta?.activa !== false,
});

// Carga rutas desde cache local y Firestore.
// Fuente principal para nuevas rutas: col('rutas_admin').
// También mezcla rutas detectadas en flotilla_global_v2 (legacy/respaldo).
export const cargarRutas = async () => {
  // Offline fallback desde AsyncStorage
  let rutasCache = [];
  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        rutasCache = parsed.map(normalizarRuta).filter((r) => r.id && r.nombre);
      }
    }
  } catch (e) {
    console.log("Error leyendo cache de rutas", e);
  }

  // Si no hay conexión a Firebase, usar cache offline
  if (!db) {
    setRutas(rutasCache);
    return rutasCache;
  }

  try {
    const snap = await getDocs(collection(db, COLECCIONES.rutas));
    const rutasMap = new Map();
    try {
      const snapAdmin = await getDocs(collection(db, col('rutas_admin')));
      snapAdmin.forEach((d) => {
        const r = normalizarRuta({ id: d.id, ...(d.data() || {}) });
        if (r.id && r.nombre && r.activa !== false) rutasMap.set(r.id, r);
      });
    } catch (e) {
      console.log('Error cargando rutas_admin', e?.code || e?.message);
    }
    // Extraer rutas únicas desde flotilla_global_v2 (respaldo/legacy)
    snap.forEach((d) => {
      const data = d.data() || {};
      const rutaNombre = (data.rutaActual || "").trim();
      if (rutaNombre && rutaNombre !== "Sin ruta") {
        const id = rutaNombre.toLowerCase().replace(/\s+/g, "-");
        if (!rutasMap.has(id)) {
          rutasMap.set(id, {
            id,
            nombre: rutaNombre,
            color: data.color || "Azul",
            activa: true,
          });
        }
      }
    });

    const rutas = Array.from(rutasMap.values())
      .map(normalizarRuta)
      .filter((r) => r.activa !== false);

    // Actualizar cache local
    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(rutas));
    } catch (e) {
      console.log("Error guardando cache de rutas", e);
    }

    setRutas(rutas);
    return rutas;
  } catch (e) {
    console.log("Error cargando rutas desde Firestore", e);
    // Usar cache offline si hay error de conexión
    setRutas(rutasCache);
    return rutasCache;
  }
};

// Suscribe cambios en tiempo real de rutas (global + admin) y notifica a la UI.
export const suscribirRutas = (callback) => {
  if (!db) return () => {};

  let rutasGlobal = [];
  let rutasAdmin = [];
  const emitir = () => {
    const map = new Map();
    [...rutasGlobal, ...rutasAdmin].forEach((r) => {
      const n = normalizarRuta(r);
      if (n.id && n.nombre && n.activa !== false) map.set(n.id, n);
    });
    const activas = Array.from(map.values());
    setRutas(activas);
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(activas)).catch(() => {});
    if (typeof callback === "function") callback(activas);
  };

  const unsubGlobal = onSnapshot(
    collection(db, COLECCIONES.rutas),
    (snap) => {
      const map = new Map();
      snap.forEach((d) => {
        const data = d.data() || {};
        const rutaNombre = (data.rutaActual || "").trim();
        if (rutaNombre && rutaNombre !== "Sin ruta") {
          const colorRaw = (data.color || "Azul").trim();
          const colorNormalizado = colorRaw.charAt(0).toUpperCase() + colorRaw.slice(1).toLowerCase();
          const id = rutaNombre.toLowerCase().replace(/\s+/g, "-");
          if (!map.has(id)) map.set(id, { id, nombre: rutaNombre, color: colorNormalizado, activa: true });
        }
      });
      rutasGlobal = Array.from(map.values());
      emitir();
    },
    (error) => console.log("Error en listener de rutas:", error?.message || error)
  );

  const unsubAdmin = onSnapshot(
    collection(db, col('rutas_admin')),
    (snap) => {
      rutasAdmin = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
      emitir();
    },
    (error) => console.log("Error en listener rutas_admin:", error?.message || error)
  );

  return () => { try { unsubGlobal(); } catch {} try { unsubAdmin(); } catch {} };
};

// Crea/actualiza una ruta manualmente en Firestore y cache local.
export const agregarRuta = async (nombre, color = "Azul") => {
  const limpio = (nombre || "").trim();
  if (!limpio) throw new Error("Escribe el nombre de la ruta");
  if (limpio.length < 3) throw new Error("El nombre debe tener al menos 3 caracteres");

  const id = slug(limpio);
  if (!id) throw new Error("Nombre de ruta inválido");

  const colorNormalizado = (color || "Azul").trim().charAt(0).toUpperCase() + (color || "Azul").trim().slice(1).toLowerCase();
  const ruta = {
    id,
    nombre: limpio,
    color: colorNormalizado,
    activa: true,
    creadaEn: Date.now(),
    origen: "app_chofer",
  };

  // Guardar en Firestore PRIMERO - si no hay conexión, fallar
  if (!db) {
    throw new Error("No hay conexión a Firebase. Verifica tu conexión a Internet.");
  }

  try {
    // Guardar en flotilla_global_v2 con el ID de la ruta (sin prefijo)
    await setDoc(doc(db, COLECCIONES.rutas, id), {
      placa: id,
      unidad: id,
      chofer: "",
      color: ruta.color,
      ruta: ruta.nombre,
      rutaActual: ruta.nombre,
      estado: "Disponible",
      tipo: "ruta",
      correoTransporte: ADMIN_EMAIL,
      empresaTransporte: "Sindicato Alianza",
      timestamp: Date.now(),
      ultimaActualizacion: Date.now(),
    }, { merge: true });
  } catch (e) {
    console.log("Error guardando ruta en Firestore", e);
    throw new Error("No se pudo guardar la ruta. Verifica tu conexión a Internet.");
  }

  // Actualizar cache solo después de guardar en Firestore exitosamente
  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY);
    let rutas = cached ? JSON.parse(cached) : [];
    if (!Array.isArray(rutas)) rutas = [];
    rutas = rutas.map(normalizarRuta);

    const idx = rutas.findIndex((r) => r.id === id);
    if (idx >= 0) {
      rutas[idx] = { ...rutas[idx], ...normalizarRuta(ruta), activa: true };
    } else {
      rutas.push(normalizarRuta(ruta));
    }

    rutas = rutas.filter((r) => r.activa !== false);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(rutas));
    setRutas(rutas);
  } catch (e) {
    console.log("Error actualizando cache de rutas", e);
  }

  return normalizarRuta(ruta);
};

// ---------- COLORES ----------
// Normaliza un color para uso consistente en UI/cache.
const normalizarColor = (color) => ({
  id: color?.id || "",
  nombre: color?.nombre || "",
  hex: color?.hex || "#9CA3AF",
  activa: color?.activa !== false,
});

// Carga colores desde cache y Firestore (incluye colores_admin con hex).
export const cargarColores = async () => {
  let colores = [...COLORES_POR_DEFECTO];

  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY_COLORES);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        colores = parsed.map(normalizarColor).filter((c) => c.id && c.nombre);
      }
    }
  } catch (e) {
    console.log("Error leyendo cache de colores", e);
  }

  try {
    if (!db) return colores;
    const snap = await getDocs(collection(db, COLECCIONES.colores));
    const coloresMap = new Map();
    // Colores creados por admin (incluyen hex)
    try {
      const snapAdmin = await getDocs(collection(db, col('colores_admin')));
      snapAdmin.forEach((d) => {
        const c = normalizarColor({ id: d.id, ...(d.data() || {}) });
        if (c.id && c.nombre && c.activa !== false) coloresMap.set(c.id, c);
      });
    } catch (e) {
      console.log('Error cargando colores_admin', e?.code || e?.message);
    }
    snap.forEach((d) => {
      const data = d.data() || {};
      const colorRaw = (data.color || "").trim();
      if (colorRaw) {
        const colorNombre = colorRaw.charAt(0).toUpperCase() + colorRaw.slice(1).toLowerCase();
        const id = colorNombre.toLowerCase();
        if (!coloresMap.has(id)) {
          coloresMap.set(id, {
            id,
            nombre: colorNombre,
            activa: true,
          });
        }
      }
    });

    const desdeFirestore = Array.from(coloresMap.values());

    if (desdeFirestore.length > 0) {
      const merged = [...colores];
      for (const c of desdeFirestore) {
        const idx = merged.findIndex((m) => m.id === c.id);
        if (idx >= 0) {
          merged[idx] = { ...merged[idx], ...c, activa: c.activa !== false };
        } else {
          merged.push(c);
        }
      }
      colores = merged.filter((c) => c.activa !== false);
      try {
        await AsyncStorage.setItem(CACHE_KEY_COLORES, JSON.stringify(colores));
      } catch (e) {
        console.log("Error guardando cache de colores", e);
      }
    } else {
      // Sembrar colores por defecto si la colección está vacía
      try {
        for (const c of COLORES_POR_DEFECTO) {
          await setDoc(doc(db, COLECCIONES.colores, c.id), {
            id: c.id,
            nombre: c.nombre,
            hex: c.hex,
            activa: true,
            creadaEn: Date.now(),
            origen: "sistema",
          }, { merge: true });
        }
        colores = COLORES_POR_DEFECTO.map(normalizarColor);
        try {
          await AsyncStorage.setItem(CACHE_KEY_COLORES, JSON.stringify(colores));
        } catch (e) {
          console.log("Error guardando cache de colores", e);
        }
      } catch (e) {
        console.log("Error sembrando colores por defecto", e);
      }
    }
  } catch (e) {
    console.log("Error cargando colores desde Firestore", e);
  }

  return colores;
};

// Crea/actualiza un color en Firestore y cache local.
export const agregarColor = async (nombre, hex = "#9CA3AF") => {
  const limpio = (nombre || "").trim();
  if (!limpio) throw new Error("Escribe el nombre del color");
  if (limpio.length < 2) throw new Error("El nombre debe tener al menos 2 caracteres");

  const id = slug(limpio);
  if (!id) throw new Error("Nombre de color inválido");

  const colorNormalizado = limpio.charAt(0).toUpperCase() + limpio.slice(1).toLowerCase();
  const color = {
    id,
    nombre: colorNormalizado,
    hex: hex || "#9CA3AF",
    activa: true,
    creadaEn: Date.now(),
    origen: "app_chofer",
  };

  try {
    if (db) {
      // Guardar en flotilla_global_v2 con el ID del color
      const idDocumento = `color_${id}`;
      await setDoc(doc(db, COLECCIONES.colores, idDocumento), {
        placa: idDocumento,
        unidad: idDocumento,
        chofer: "",
        color: color.nombre,
        ruta: "Sin ruta",
        rutaActual: "Sin ruta",
        estado: "Disponible",
        tipo: "color",
        correoTransporte: ADMIN_EMAIL,
        empresaTransporte: "Sindicato Alianza",
        timestamp: Date.now(),
        ultimaActualizacion: Date.now(),
      }, { merge: true });
    }
  } catch (e) {
    console.log("Error guardando color en Firestore", e);
    throw e;
  }

  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY_COLORES);
    let colores = cached ? JSON.parse(cached) : [...COLORES_POR_DEFECTO];
    if (!Array.isArray(colores)) colores = [...COLORES_POR_DEFECTO];
    colores = colores.map(normalizarColor);

    const idx = colores.findIndex((c) => c.id === id);
    if (idx >= 0) {
      colores[idx] = { ...colores[idx], ...color, activa: true };
    } else {
      colores.push(normalizarColor(color));
    }

    colores = colores.filter((c) => c.activa !== false);
    await AsyncStorage.setItem(CACHE_KEY_COLORES, JSON.stringify(colores));
  } catch (e) {
    console.log("Error actualizando cache de colores", e);
  }

  return normalizarColor(color);
};
