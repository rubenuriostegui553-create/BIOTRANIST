// ============================================================
//  CONFIGURACIÓN COMPARTIDA (app del chofer y app del estudiante)
// ============================================================

// Correo del administrador de la escuela. Todas las colecciones de
// Firestore terminan con este texto (el sistema es multi-escuela).
export const ADMIN_EMAIL = "uva998811@gmail.com";

export const col = (nombre) => `${nombre}_${ADMIN_EMAIL}`;

// Colección global única para flotilla, rutas y colores
export const COLECCION_FLOTILLA = "flotilla_global_v2";

export const COLECCIONES = {
  gps: COLECCION_FLOTILLA,
  alumnos: col("alumnos"),
  viajes: col("viajes"),
  alertas: col("alertas"),
  rutas: COLECCION_FLOTILLA,
  colores: COLECCION_FLOTILLA,
};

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

// Colores por defecto para sembrar la colección de colores en Firestore.
// Cada color tiene un id (slug), nombre visible y código HEX para el panel web.
export const COLORES_POR_DEFECTO = [
  { id: "azul", nombre: "Azul", hex: "#3B82F6" },
  { id: "verde", nombre: "Verde", hex: "#22C55E" },
  { id: "rojo", nombre: "Rojo", hex: "#EF4444" },
  { id: "amarillo", nombre: "Amarillo", hex: "#FACC15" },
  { id: "naranja", nombre: "Naranja", hex: "#FB923C" },
  { id: "dorado", nombre: "Dorado", hex: "#D4AF37" },
  { id: "cafe", nombre: "Cafe", hex: "#8B5E3C" },
  { id: "blanco", nombre: "Blanco", hex: "#F8FAFC" },
];

// Paleta de HEX sugeridos para cuando se agregue un color nuevo.
export const PALETA_HEX = [
  "#3B82F6", "#22C55E", "#EF4444", "#FACC15",
  "#FB923C", "#D4AF37", "#8B5E3C", "#F8FAFC",
  "#A855F7", "#EC4899", "#14B8A6", "#6366F1",
  "#F97316", "#84CC16", "#0EA5E9", "#6B7280",
];

// Las rutas se cargan exclusivamente desde Firestore (colección rutas_uva998811@gmail.com).
// Este arreglo es solo una caché en memoria que se actualiza con setRutas().
// NO contiene datos por defecto: la fuente de verdad es Firebase.
let RUTAS = [];

export const getRutas = () => RUTAS;

export const setRutas = (rutas) => {
  if (Array.isArray(rutas) && rutas.length > 0) {
    RUTAS = rutas.filter((r) => r && r.id && r.nombre);
  }
};

export const UNIDADES = Array.from({ length: 10 }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  return { id: `unidad_${n}`, nombre: `Unidad ${n}` };
});

// El NIP del chofer valida la unidad que seleccionó al iniciar el turno.
// Agrega un renglón por chofer:  "NIP": "unidad_XX"
export const NIPS_UNIDADES = {
  "2222": "unidad_05",
  "1208": "unidad_01",
  "2007": "unidad_07",
  "3814": "unidad_03",
  "1234": "unidad_02",
  "4321": "unidad_04",
  "5678": "unidad_06",
  "8765": "unidad_08",
  "1111": "unidad_09",
  "9999": "unidad_10",
};

// Contenido del QR que escanea la app del estudiante.
// Incluye el código de verificación de 4 dígitos. Ejemplo:
//   {"unidad":"unidad_05","ruta":"centro","codigoVerificacion":"1234"}
export const contenidoQR = (unidad, ruta, codigoVerificacion) =>
  JSON.stringify({ unidad, ruta, codigoVerificacion });

export const nombreDeRuta = (id) =>
  getRutas().find((r) => r.id === id)?.nombre ?? id;

export const nombreDeUnidad = (id) =>
  UNIDADES.find((u) => u.id === id)?.nombre ?? id;

