// ============================================================
// CONFIGURACIÓN COMPARTIDA (app del chofer y app del estudiante)
// ============================================================
// Este archivo centraliza constantes y helpers usados por varias pantallas/servicios.
// No contiene secretos críticos de negocio; los NIP reales se validan en servidor.

// Correo del administrador/escuela. Se usa como namespace de colecciones en Firestore.
export const ADMIN_EMAIL = "uva998811@gmail.com";

// Helper para construir nombres de colecciones por escuela/administrador.
// Ejemplo: col('viajes') => 'viajes_uva998811@gmail.com'
export const col = (nombre) => `${nombre}_${ADMIN_EMAIL}`;

// Colección global única para flotilla (documentos de unidades).
export const COLECCION_FLOTILLA = "flotilla_global_v2";

// Colección global para reportes relacionados con choferes.
export const COLECCION_REPORTES_CHOFERES = "reportes_choferes_global";
// Colección nueva de usuarios choferes (modelo actual).
export const COLECCION_USUARIOS_CHOFERES = "usuarios_choferes";
// Colección de administradores.
export const COLECCION_ADMINS = "admins";
// Colección legacy (compatibilidad con datos anteriores).
export const COLECCION_USUARIOS_LEGACY = "usuarios";

// Mapa de colecciones usadas por la app.
export const COLECCIONES = {
  gps: COLECCION_FLOTILLA,
  reportesChoferes: COLECCION_REPORTES_CHOFERES,
  alumnos: col("alumnos"),
  viajes: col("viajes"),
  alertas: col("alertas"),
  rutas: COLECCION_FLOTILLA,
  colores: COLECCION_FLOTILLA,
};

// Catálogo base de nombres de color (UI).
export const COLORES_UNIDAD = [
  { id: "Azul", nombre: "Azul" },
  { id: "Verde", nombre: "Verde" },
  { id: "Rojo", nombre: "Rojo" },
  { id: "Amarillo", nombre: "Amarillo" },
  { id: "Naranja", nombre: "Naranja" },
  { id: "Dorado", nombre: "Dorado" },
  { id: "Cafe", nombre: "Cafe" },
  { id: "Blanco", nombre: "Blanco" },
];

// Colores por defecto para sembrar/mostrar en Firestore (incluye HEX).
export const COLORES_POR_DEFECTO = [
  { id: "azul", nombre: "Azul", hex: "#3B82F6" },
  { id: "verde", nombre: "Verde", hex: "#22C55E" },
  { id: "rojo", nombre: "Rojo", hex: "#EF4444" },
  { id: "amarillo", nombre: "Amarillo", hex: "#FACC15" },
  { id: "naranja", nombre: "Naranja", hex: "#FB923C" },
  { id: "dorado", nombre: "Dorado", hex: "#D6AD36" },
  { id: "cafe", nombre: "Cafe", hex: "#8B5E3C" },
  { id: "blanco", nombre: "Blanco", hex: "#F8FAFC" },
];

// Paleta de colores HEX sugeridos para nuevos colores.
export const PALETA_HEX = [
  "#3B82F6", "#22C55E", "#EF4444", "#FACC15",
  "#FB923C", "#D6AD36", "#8B5E3C", "#F8FAFC",
  "#A855F7", "#EC4899", "#14B8A6", "#6366F1",
  "#F97316", "#84CC16", "#0EA5E9", "#6B7280",
];

// Caché en memoria de rutas cargadas desde Firestore.
// La fuente de verdad es Firestore; aquí solo se guarda la última lista válida.
let RUTAS = [];

// Devuelve la lista actual de rutas en memoria.
export const getRutas = () => RUTAS;

// Actualiza la caché en memoria de rutas (solo rutas válidas con id y nombre).
export const setRutas = (rutas) => {
  if (Array.isArray(rutas) && rutas.length > 0) {
    RUTAS = rutas.filter((r) => r && r.id && r.nombre);
  }
};

// Lista base local de unidades (respaldo/UI). La app también intenta cargar desde Firestore.
export const UNIDADES = Array.from({ length: 10 }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  return { id: `unidad_${n}`, nombre: `Unidad ${n}` };
});

// Los NIP NO van en el bundle. Se validan en servidor (Cloud Function / datos protegidos).
// Este objeto queda vacío a propósito.
let nipsParseados = {};
export const NIPS_UNIDADES = nipsParseados;

// Genera el contenido JSON del QR que escanea la app del estudiante.
// Incluye unidad, ruta y código de verificación.
export const contenidoQR = (unidad, ruta, codigoVerificacion) =>
  JSON.stringify({ unidad, ruta, codigoVerificacion });

// Obtiene el nombre visible de una ruta por id (o devuelve el id si no existe).
export const nombreDeRuta = (id) =>
  getRutas().find((r) => r.id === id)?.nombre ?? id;

// Obtiene el nombre visible de una unidad por id (o devuelve el id si no existe).
export const nombreDeUnidad = (id) =>
  UNIDADES.find((u) => u.id === id)?.nombre ?? id;
