import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, doc, getDocs, setDoc, onSnapshot } from "firebase/firestore";
import { COLECCIONES, getRutas, setRutas, COLORES_POR_DEFECTO } from "./Config";
import { db } from "./Firebase";

const CACHE_KEY = "biotransit_rutas_cache_v2";
const CACHE_KEY_COLORES = "biotransit_colores_cache_v1";

const slug = (texto = "") =>
  texto
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

const normalizarRuta = (ruta) => ({
  id: ruta?.id || "",
  nombre: ruta?.nombre || "",
  color: ruta?.color || "Azul",
  activa: ruta?.activa !== false,
});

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
    // Extraer rutas únicas desde flotilla_global_v2
    const rutasMap = new Map();
    snap.forEach((d) => {
      const data = d.data() || {};
      const rutaNombre = (data.rutaActual || "").trim();
      if (rutaNombre && rutaNombre !== "Sin ruta") {
        if (!rutasMap.has(rutaNombre)) {
          rutasMap.set(rutaNombre, {
            id: rutaNombre.toLowerCase().replace(/\s+/g, "-"),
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

// Listener en tiempo real para actualizaciones de rutas
export const suscribirRutas = (callback) => {
  if (!db) return () => {};

  const unsubscribe = onSnapshot(
    collection(db, COLECCIONES.rutas),
    (snap) => {
      const rutasMap = new Map();
      snap.forEach((d) => {
        const data = d.data() || {};
        const rutaNombre = (data.rutaActual || "").trim();
        if (rutaNombre && rutaNombre !== "Sin ruta") {
          if (!rutasMap.has(rutaNombre)) {
            rutasMap.set(rutaNombre, {
              id: rutaNombre.toLowerCase().replace(/\s+/g, "-"),
              nombre: rutaNombre,
              color: data.color || "Azul",
              activa: true,
            });
          }
        }
      });
      const activas = Array.from(rutasMap.values())
        .map(normalizarRuta)
        .filter((r) => r.activa !== false);
      setRutas(activas);
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(activas)).catch(() => {});
      if (typeof callback === "function") callback(activas);
    },
    (error) => {
      console.log("Error en listener de rutas:", error?.message || error);
    }
  );

  return unsubscribe;
};

export const agregarRuta = async (nombre, color = "Azul") => {
  const limpio = (nombre || "").trim();
  if (!limpio) throw new Error("Escribe el nombre de la ruta");
  if (limpio.length < 3) throw new Error("El nombre debe tener al menos 3 caracteres");

  const id = slug(limpio);
  if (!id) throw new Error("Nombre de ruta inválido");

  const ruta = {
    id,
    nombre: limpio,
    color: color || "Azul",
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
      unidad: id,
      color: ruta.color,
      rutaActual: ruta.nombre,
      ruta: ruta.nombre,
      estado: "Disponible",
      coordenadas: { lat: 24.0277, lng: -104.6531 },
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
const normalizarColor = (color) => ({
  id: color?.id || "",
  nombre: color?.nombre || "",
  hex: color?.hex || "#9CA3AF",
  activa: color?.activa !== false,
});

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
    const desdeFirestore = [];
    const coloresMap = new Map();
    snap.forEach((d) => {
      const data = d.data() || {};
      const colorNombre = (data.color || "").trim();
      if (colorNombre) {
        if (!coloresMap.has(colorNombre)) {
          coloresMap.set(colorNombre, {
            id: colorNombre.toLowerCase(),
            nombre: colorNombre,
            hex: "#9CA3AF",
            activa: true,
          });
        }
      }
    });

    const desdeFirestoreColores = Array.from(coloresMap.values());

    if (desdeFirestoreColores.length > 0) {
      const merged = [...colores];
      for (const c of desdeFirestoreColores) {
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

export const agregarColor = async (nombre, hex = "#9CA3AF") => {
  const limpio = (nombre || "").trim();
  if (!limpio) throw new Error("Escribe el nombre del color");
  if (limpio.length < 2) throw new Error("El nombre debe tener al menos 2 caracteres");

  const id = slug(limpio);
  if (!id) throw new Error("Nombre de color inválido");

  const color = {
    id,
    nombre: limpio,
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
        unidad: idDocumento,
        color: color.nombre,
        rutaActual: "Sin ruta",
        ruta: "Sin ruta",
        estado: "Disponible",
        coordenadas: { lat: 24.0277, lng: -104.6531 },
        timestamp: Date.now(),
        ultimaActualizacion: Date.now(),
      }, { merge: true });
    }
  } catch (e) {
    console.log("Error guardando color en Firestore", e);
    throw e;
  }

  // Registrar en flotilla_global_v2 para que el panel web y la app del alumno
  // vean el color en sus filtros, aunque no haya un chofer en servicio
  try {
    if (db) {
      const idDocumento = `color_${id}`;
      await setDoc(doc(db, COLECCIONES.colores, idDocumento), {
        unidad: idDocumento,
        color: color.nombre,
        rutaActual: "Sin ruta",
        ruta: "Sin ruta",
        estado: "Disponible",
        coordenadas: { lat: 24.0277, lng: -104.6531 },
        timestamp: Date.now(),
        ultimaActualizacion: Date.now(),
      }, { merge: true });
    }
  } catch (e) {
    console.log("Error registrando color en flotilla_global_v2", e);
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
