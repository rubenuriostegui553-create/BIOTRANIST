import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  // Clipboard,
  Dimensions,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { getRandomValues as getRandomValuesExpo } from 'expo-crypto';
import { createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import { initializeApp, getApps, getApp } from "firebase/app";
import { db } from "../config/Firebase";
import Logo from "../components/Logo";
import { col, COLORES_POR_DEFECTO, COLECCION_FLOTILLA, COLECCION_REPORTES_CHOFERES, UNIDADES as UNIDADES_BASE, nombreDeUnidad, NIPS_UNIDADES, ADMIN_EMAIL } from "../config/Config";
import { useFonts } from "expo-font";
import { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from "@expo-google-fonts/poppins";
import { Roboto_400Regular, Roboto_500Medium, Roboto_700Bold } from "@expo-google-fonts/roboto";
import {
  FileText, Users, UserPlus, BusFront, History, Search, Home, Menu, LogOut,
  MapPin, Route, CircleCheck, AlertTriangle, Settings, Shield,
  Edit2, Trash2, Eye, Plus, X, Check, Copy, Filter, ChevronDown,
  ClipboardList,
} from "lucide-react-native";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const IS_DESKTOP = SCREEN_WIDTH >= 768;
const NIPS_UNIDADES_INVERT = Object.entries(NIPS_UNIDADES || {}).reduce((acc, [nip, unidad]) => { acc[unidad] = nip; return acc; }, {});
let WebViewComp = null;
if (Platform.OS !== "web") {
  try { WebViewComp = require("react-native-webview").WebView; } catch {}
}

// Solo mostramos reportes vinculados a choferes. La colección
// reportes_choferes_global también puede contener bugs generales de la app,
// que se excluyen aquí para cumplir con el filtro solicitado.
const esReporteDeChofer = (r = {}) => {
  if (!r || typeof r !== "object") return false;
  const origen = String(r.origenApp || r.appOrigen || "").toLowerCase();
  const tipo = String(r.tipo || r.categoria || "").toLowerCase();
  const desdeChofer = origen.includes("chofer") || r.usuarioReporta?.rol === "chofer" || r.rolReporta === "chofer";

  // Los bugs de la app no son reportes de conductor/unidad, aunque vengan de
  // la app de choferes. Se excluyen siempre para no mezclar incidencias.
  if (tipo.includes("bug")) return false;
  return (
    r.enviadoAChoferes === true ||
    desdeChofer ||
    tipo.includes("conductor") ||
    tipo.includes("unidad") ||
    tipo.includes("chofer")
  );
};

const normalizarEstadoReporte = (estado = "") => String(estado || "").trim().toLowerCase();

const isReporteResuelto = (estado = "", resuelta = false) => {
  const e = normalizarEstadoReporte(estado);
  return resuelta === true || e.includes("arreglado") || e.includes("resuelto") || e.includes("resuelta");
};

const statusLabel = (estado = "", resuelta = false) => {
  const e = normalizarEstadoReporte(estado);
  if (isReporteResuelto(estado, resuelta)) return "Arreglado";
  if (e.includes("en proceso") || e.includes("en revisión") || e.includes("en revision")) return "En proceso";
  if (e.includes("en lista") || e.includes("pendiente")) return "En lista";
  return estado || "En lista";
};

const statusColor = (estado = "", resuelta = false) => {
  const e = normalizarEstadoReporte(estado);
  if (isReporteResuelto(estado, resuelta)) return "#22C55E";
  if (e.includes("en proceso") || e.includes("en revisión") || e.includes("en revision")) return "#F59E0B";
  if (e.includes("en lista") || e.includes("pendiente")) return "#EF4444";
  return "#9CA3AF";
};

const toTurnoMs = (value) => {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value?.seconds === "number") return value.seconds * 1000 + Math.round((value.nanoseconds || 0) / 1e6);
  if (typeof value?.toMillis === "function") { try { return value.toMillis(); } catch { return 0; } }
  const numeric = Number(value);
  if (Number.isFinite(numeric) && String(value).trim() !== "") return numeric;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizarTexto = (value) => String(value || "").trim().toLowerCase();

const fechaReporteMs = (r = {}) => {
  if (typeof r.timestamp === "number") return r.timestamp;
  if (typeof r.fecha === "number") return r.fecha;
  if (typeof r.fecha === "string") {
    const valor = r.hora ? `${r.fecha}T${String(r.hora).slice(0, 5)}:00` : r.fecha;
    const t = Date.parse(valor);
    if (!Number.isNaN(t)) return t;
  }
  if (r.fechaServidor?.seconds) return r.fechaServidor.seconds * 1000;
  return 0;
};

const emptyUnit = () => ({
  id: "", numeroEconomico: "", matricula: "", nip: "", marca: "", modelo: "", anio: "",
  color: "Azul", capacidad: "", estado: "Activa", rutaAsignada: "", conductorAsignado: "",
  observaciones: "", fechaRegistro: Date.now(),
});

class SectionErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state = { hasError:false, err:null }; }
  static getDerivedStateFromError(err){ return { hasError:true, err }; }
  componentDidCatch(err,info){ console.log('SectionErrorBoundary', err, info); }
  render(){
    if(this.state.hasError){
      return <View style={{padding:20}}><Text style={{color:'#EF4444',fontWeight:'bold',marginBottom:8}}>Error en esta sección</Text><Text style={{color:'#9CA3AF',fontSize:12}}>{String(this.state.err?.message||'Error')}</Text><TouchableOpacity style={{marginTop:10,backgroundColor:'#D6AD36',padding:10,borderRadius:8,alignSelf:'flex-start'}} onPress={()=>this.setState({hasError:false,err:null})}><Text style={{color:'#0B0D0F',fontWeight:'bold'}}>Reintentar</Text></TouchableOpacity></View>;
    }
    return this.props.children;
  }
}

class MapErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError(){ return { hasError: true }; }
  componentDidCatch(e){ console.log("MapErrorBoundary", e); }
  render(){
    if (this.state.hasError) return <View style={{flex:1,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#9CA3AF"}}>No se pudo cargar el mapa.</Text></View>;
    return this.props.children;
  }
}

function WebMapEmbed({ html, markers }) {
  const frameRef = useRef(null);
  const loadedRef = useRef(false);
  const lastMarkersRef = useRef(markers);
  const htmlValue = html || "";

  useEffect(() => {
    lastMarkersRef.current = markers;
    if (Platform.OS !== "web") return;
    const frame = frameRef.current;
    if (!frame || !loadedRef.current) return;
    try { frame.contentWindow?.postMessage({ type: "markers", markers: lastMarkersRef.current || [] }, "*"); } catch {}
  }, [markers]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const id = setInterval(() => {
      const frame = frameRef.current;
      if (!frame || !loadedRef.current) return;
      try { frame.contentWindow?.postMessage({ type: "markers", markers: lastMarkersRef.current || [] }, "*"); } catch {}
    }, 5000);
    return () => clearInterval(id);
  }, []);

  if (Platform.OS !== "web") return null;

  return (
    <View style={{ width: "100%", height: "100%" }}>
      <iframe
        ref={frameRef}
        title="mapa-gps"
        srcDoc={htmlValue}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%", border: "none", zIndex: 1 }}
        onLoad={() => {
          loadedRef.current = true;
          const frame = frameRef.current;
          try { frame?.contentWindow?.postMessage({ type: "markers", markers: lastMarkersRef.current || [] }, "*"); } catch {}
        }}
      />
    </View>
  );
}

const MAP_BASE_HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1.0">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#map{height:100%;margin:0;padding:0;background:#111417}.leaflet-popup-content-wrapper{background:#fff;color:#111;border-radius:10px}</style>
</head><body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var map = L.map('map', { zoomControl: true }).setView([24.0277,-104.6532], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
  var layer = L.layerGroup().addTo(map);
  function renderMarkers(markers){
    layer.clearLayers();
    var bounds = [];
    (markers || []).forEach(function(m){
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) return;
      var color = m.colorHex || '#D6AD36';
      var busSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="white" xmlns="http://www.w3.org/2000/svg"><path d="M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4S4 2.5 4 6v10zm3.5 1A1.5 1.5 0 1 1 7.5 14 1.5 1.5 0 0 1 7.5 17zm9 0A1.5 1.5 0 1 1 16.5 14 1.5 1.5 0 0 1 16.5 17zM6 6h12v5H6z"/></svg>';
      var icon = L.divIcon({ className:'', html:'<div style="width:34px;height:34px;border-radius:10px;background:'+color+';border:2px solid #111417;box-shadow:0 2px 8px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center">'+busSvg+'</div>', iconSize:[34,34], iconAnchor:[17,17], popupAnchor:[0,-14] });
      var marker = L.marker([m.lat,m.lng], {icon:icon}).addTo(layer);
      marker.bindPopup('<div style="font-family:Arial,sans-serif;min-width:170px"><div style="font-weight:700;margin-bottom:4px">'+(m.unidad||'')+'</div><div><b>Matrícula:</b> '+(m.matricula||'Pendiente')+'</div><div><b>Ruta:</b> '+(m.ruta||'Sin ruta')+'</div><div><b>Color:</b> '+(m.color||'N/A')+'</div><div><b>Estado:</b> '+(m.estado||'N/A')+'</div><div><b>Chofer:</b> '+(m.chofer||'No disponible')+'</div><div><b>Actualizado:</b> '+(m.ua?new Date(m.ua).toLocaleTimeString('es-MX'):'N/A')+'</div></div>');
      bounds.push([m.lat,m.lng]);
    });
    if (bounds.length === 1) map.setView(bounds[0], 15);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding:[30,30], maxZoom:15 });
  }
  window.addEventListener('message', function(event){
    var data = event.data;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch(e) { return; }
    if (!data || data.type !== 'markers') return;
    renderMarkers(data.markers || []);
  });
  document.addEventListener('message', function(event){
    var data = event.data;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch(e) { return; }
    if (!data || data.type !== 'markers') return;
    renderMarkers(data.markers || []);
  });
</script>
</body></html>`;
export default function AdminScreen({ user, rol, onLogout }) {
  const [fontsLoaded] = useFonts({ Poppins_700Bold, Poppins_600SemiBold, Poppins_500Medium, Poppins_400Regular });
  const IS_DESKTOP = Platform.OS === 'web' && Dimensions.get('window').width >= 900;

  const [cargando, setCargando] = useState(!!db);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());

  const [flotilla, setFlotilla] = useState([]);
  const [rutas, setRutas] = useState([]);
  const [unidadesGestion, setUnidadesGestion] = useState([]);
  const [turnos, setTurnos] = useState([]);
  const [reportes, setReportes] = useState([]);
  const [bugs, setBugs] = useState([]);
  const [choferes, setChoferes] = useState([]);
  const [choferesLegacy, setChoferesLegacy] = useState([]);
  const [coloresCustom, setColoresCustom] = useState([]);

  const [busquedaUnidad, setBusquedaUnidad] = useState('');
  const [busquedaChofer, setBusquedaChofer] = useState('');
  const [busquedaRuta, setBusquedaRuta] = useState('');
  const [busquedaTurno, setBusquedaTurno] = useState('');
  const [busquedaReporte, setBusquedaReporte] = useState('');
  const [filtroColorRuta, setFiltroColorRuta] = useState('Todos');
  const [filtroEstadoUnidad, setFiltroEstadoUnidad] = useState('Todas');
  const [filtroChofer, setFiltroChofer] = useState('Todos');
  const [filtroReporte, setFiltroReporte] = useState('Todos');
  const [pageUnidades, setPageUnidades] = useState(1);
  const [pageTurnos, setPageTurnos] = useState(1);
  const [pageReportes, setPageReportes] = useState(1);

  const [showChoferForm, setShowChoferForm] = useState(false);
  const [editingChofer, setEditingChofer] = useState(null);
  const [savingChofer, setSavingChofer] = useState(false);
  const [choferForm, setChoferForm] = useState({ folio: '', nombre: '', curp: '', email: '', activo: true });
  const [deactivateModal, setDeactivateModal] = useState(null);
  const [motivoInactividad, setMotivoInactividad] = useState('Incapacidad');
  const [motivoOtro, setMotivoOtro] = useState('');
  const [savingUnidad, setSavingUnidad] = useState(false);
  const [showUnidadForm, setShowUnidadForm] = useState(false);
  const [editingUnidad, setEditingUnidad] = useState(null);
  const [unidadForm, setUnidadForm] = useState({ numeroEconomico: '', matricula: '', marca: '', modelo: '', anio: '', capacidad: '', color: '', rutaAsignada: '', estado: 'Disponible' });
  const [showRutaForm, setShowRutaForm] = useState(false);
  const [editingRuta, setEditingRuta] = useState(null);
  const [savingRuta, setSavingRuta] = useState(false);
  const [rutaForm, setRutaForm] = useState({ id: '', nombre: '', color: 'Azul', activa: true });
  const [nuevoColor, setNuevoColor] = useState('');
  const [nuevoColorHex, setNuevoColorHex] = useState('');
  const [showColorForm, setShowColorForm] = useState(false);
  const [savingColor, setSavingColor] = useState(false);

  const [gpsColorOpen, setGpsColorOpen] = useState(false);
  const [gpsRutaOpen, setGpsRutaOpen] = useState(false);
  const [filtroColorGps, setFiltroColorGps] = useState('Todos');
  const [filtroRutaGps, setFiltroRutaGps] = useState('Todas');
  const [unidadGpsSeleccionada, setUnidadGpsSeleccionada] = useState(null);
  const [gpsFullscreen, setGpsFullscreen] = useState(false);
  const [gpsSignalMin, setGpsSignalMin] = useState(5);
  const [gpsFitNonce, setGpsFitNonce] = useState(0);
  const gpsWebViewRef = useRef(null);
  const [selectedReporte, setSelectedReporte] = useState(null);
  const [reporteTab, setReporteTab] = useState('choferes');
  const [copiadoNip, setCopiadoNip] = useState('');
  const [optimisticChofer, setOptimisticChofer] = useState({});

  // Stubs auto-generados para recompilar tras reconstrucción
  const [actualizandoEstadoReporte, setActualizandoEstadoReporte] = useState('');
  const [docForm, setDocForm] = useState({});
  const [editingUnit, setEditingUnit] = useState(null);
  const [estadoMenuReporte, setEstadoMenuReporte] = useState('');
  const [filtroEstadoReporte, setFiltroEstadoReporte] = useState('Todos');
  const [filtroTipoReporte, setFiltroTipoReporte] = useState('Todos');
  const [filtroTurnoConductor, setFiltroTurnoConductor] = useState('Todos');
  const [filtroTurnoDesde, setFiltroTurnoDesde] = useState('');
  const [filtroTurnoEstado, setFiltroTurnoEstado] = useState('Todos');
  const [filtroTurnoHasta, setFiltroTurnoHasta] = useState('');
  const [filtroTurnoRuta, setFiltroTurnoRuta] = useState('Todas');
  const [infColor, setInfColor] = useState('');
  const [infConductor, setInfConductor] = useState('');
  const [infDesde, setInfDesde] = useState('');
  const [infHasta, setInfHasta] = useState('');
  const [infRuta, setInfRuta] = useState('');
  const [infUnidad, setInfUnidad] = useState('');
  const [nipModal, setNipModal] = useState(null);
  const [nipView, setNipView] = useState(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const [savingUnit, setSavingUnit] = useState(false);
  const [showDocForm, setShowDocForm] = useState(false);
  const [showUnitForm, setShowUnitForm] = useState(false);
  const [tabActiva, setTabActiva] = useState('inicio');
  const [turnoDetalle, setTurnoDetalle] = useState(null);
  const [turnosFiltrosAvanzados, setTurnosFiltrosAvanzados] = useState(false);
  const [turnosPagina, setTurnosPagina] = useState(1);
  const [unitForm, setUnitForm] = useState({});
    const unidadesGestionEfectivas = useMemo(() => {
    const map = new Map();
    (UNIDADES_BASE || []).forEach((u) => {
      const id = String(u?.id || '').trim();
      if (!/^unidad_\d+$/i.test(id)) return;
      map.set(id, { id, numeroEconomico: id.replace('unidad_',''), numeroUnidad: id.replace('unidad_',''), unidad: u.nombre || nombreDeUnidad(id), matricula: '', estado: 'Disponible' });
    });
    const fuente = [
      ...(Array.isArray(flotilla) ? flotilla : []),
      ...(Array.isArray(unidadesGestion) ? unidadesGestion : []),
    ];
    fuente.forEach((u) => {
      const id = String(u?.id || '').trim();
      if (!/^unidad_\d+$/i.test(id)) return;
      if (u?.tipo === 'ruta' || u?.tipo === 'color') return;
      const prev = map.get(id) || { id };
      map.set(id, {
        ...prev,
        ...u,
        id,
        numeroEconomico: u.numeroEconomico || u.numeroUnidad || prev.numeroEconomico || id.replace('unidad_',''),
        numeroUnidad: u.numeroUnidad || u.numeroEconomico || prev.numeroUnidad || id.replace('unidad_',''),
        matricula: u.matricula || prev.matricula || '',
        estado: u.estado || prev.estado || 'Disponible',
      });
    });
    return Array.from(map.values()).sort((a,b)=>String(a.id).localeCompare(String(b.id),'es',{numeric:true}));
  }, [unidadesGestion, flotilla]);

  const unidadesEnRuta = useMemo(() => (Array.isArray(flotilla) ? flotilla : []).filter((u) => {
    const id = String(u?.id || "");
    if (!id || id.startsWith("color_") || u?.tipo === "ruta" || u?.tipo === "color") return false;
    return String(u?.estado || "").trim().toLowerCase() === "en movimiento";
  }), [flotilla]);
  const choferesTrabajando = useMemo(() => {
    const names = (Array.isArray(unidadesEnRuta) ? unidadesEnRuta : [])
      .map((u) => String(u?.chofer || "").trim())
      .filter(Boolean);
    return Array.from(new Set(names));
  }, [unidadesEnRuta]);
  const documentos = [];
  const [filtroTurnoColor, setFiltroTurnoColor] = useState('Todos');
  const [filtroTurnoMatricula, setFiltroTurnoMatricula] = useState('Todos');
  const [filtroTurnoUnidad, setFiltroTurnoUnidad] = useState('Todos');
  const historial = Array.isArray(turnos) ? turnos : [];
  const localChoferUpdatesRef = useRef({});
  const reportesChoferes = Array.isArray(reportes) ? reportes : [];

  const optimisticChoferRef = useRef({});


  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (!db) return;
    const unsubs = [];
    const safe = (name, fn) => { try { unsubs.push(fn()); } catch (e) { console.log('listener error', name, e?.message || e); } };

    safe('flotilla', () => onSnapshot(collection(db, COLECCION_FLOTILLA), (snap) => {
      setFlotilla(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setCargando(false);
    }, (e) => { console.log('flotilla', e?.message); setCargando(false); }));

    safe('rutas', () => onSnapshot(collection(db, col('rutas_admin')), (snap) => {
      const l = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      l.sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es'));
      setRutas(l);
    }, (e) => { console.log('rutas listener error', e?.code || e?.message || e); }));

    safe('unidades', () => onSnapshot(collection(db, col('unidades')), (snap) => {
      setUnidadesGestion(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (e) => { console.log('unidades listener error', e?.code || e?.message || e); }));

    safe('turnos', () => onSnapshot(collection(db, col('historial_turnos')), (snap) => {
      const l = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      l.sort((a,b)=> (b.inicio||b.timestamp||0) - (a.inicio||a.timestamp||0));
      setTurnos(l);
    }, (e) => { console.log('turnos listener error', e?.code || e?.message || e); }));

    safe('reportes', () => onSnapshot(collection(db, COLECCION_REPORTES_CHOFERES), (snap) => {
      const l = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      l.sort((a,b)=> (b.timestamp||0) - (a.timestamp||0));
      setReportes(l);
    }, () => {}));

    safe('bugs', () => onSnapshot(collection(db, col('bugs')), (snap) => {
      const l = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      l.sort((a,b)=> (b.timestamp||0) - (a.timestamp||0));
      setBugs(l);
    }, () => {}));

    safe('choferes', () => onSnapshot(collection(db, 'usuarios_choferes'), (snap) => {
      const now = Date.now();
      const l = snap.docs.map(d => {
        const data = { ...d.data(), id: d.id, uid: d.id };
        const ov = optimisticChoferRef.current[d.id];
        if (ov && ov.until > now) return { ...data, ...ov.data };
        return data;
      });
      l.sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es'));
      setChoferes(l);
    }, () => {}));

    safe('choferes_legacy', () => onSnapshot(collection(db, 'usuarios'), (snap) => {
      const l = snap.docs.map(d => ({ ...d.data(), id: d.id, uid: d.id }));
      l.sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es'));
      setChoferesLegacy(l);
    }, () => {}));

    safe('colores', () => onSnapshot(collection(db, col('colores_admin')), (snap) => {
      const l = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      l.sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es'));
      setColoresCustom(l);
    }, () => {}));

    return () => { unsubs.forEach(u => { try { u && u(); } catch {} }); };
  }, []);

  useEffect(() => { optimisticChoferRef.current = optimisticChofer; }, [optimisticChofer]);

  const choferesMerged = useMemo(() => {
    const map = new Map();
    const keyFor = (c) => {
      const uid = String(c?.uid || c?.id || '').trim();
      const folio = String(c?.folio || '').trim();
      const email = String(c?.email || '').trim().toLowerCase();
      return uid || (folio ? `folio:${folio}` : '') || (email ? `email:${email}` : '');
    };
    (choferesLegacy || []).forEach((c) => { const k = keyFor(c); if (k) map.set(k, { ...c, _coleccion: c._coleccion || 'usuarios' }); });
    (choferes || []).forEach((c) => {
      const k = keyFor(c);
      if (!k) return;
      const prev = map.get(k) || {};
      map.set(k, { ...prev, ...c, uid: c.uid || c.id || prev.uid || prev.id, id: c.id || prev.id, _coleccion: 'usuarios_choferes' });
    });
    return Array.from(map.values()).filter((c) => {
      const rol = String(c.rol || c.role || '').trim().toLowerCase();
      const email = String(c.email || '').trim().toLowerCase();
      if (email === String(ADMIN_EMAIL || '').trim().toLowerCase()) return false;
      return rol !== 'admin';
    });
  }, [choferes, choferesLegacy]);

  const choferesActivos = useMemo(() => choferesMerged.filter(c => c.activo !== false && c.activo !== 'false'), [choferesMerged]);

  const gpsData = useMemo(() => {
    const coloresSet = new Set();
    const addColor = (v) => { if (v && String(v).trim()) coloresSet.add(String(v).trim()); };
    rutas.forEach((r) => addColor(r?.color));
    flotilla.forEach((f) => addColor(f?.color));
    unidadesGestion.forEach((u) => addColor(u?.color));
    (coloresCustom || []).forEach((c) => addColor(c?.nombre));
    ["Amarillo","Azul","Blanco","Café","Dorado","Gris","Morado","Naranja","Rojo","Verde"].forEach(addColor);
    const coloresOpts = ["Todos", ...Array.from(coloresSet).filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'))];

    const rutasPorColor = rutas.filter((r) => r.activa !== false && (filtroColorGps === "Todos" || String(r.color).trim().toLowerCase() === filtroColorGps.toLowerCase()));
    const rutasDesdeFlotilla = flotilla
      .filter((f) => !String(f.id||'').startsWith('color_'))
      .filter((f) => filtroColorGps === "Todos" || String(f.color || '').trim().toLowerCase() === filtroColorGps.toLowerCase())
      .map((f) => String(f.rutaActual || f.ruta || '').trim())
      .filter(Boolean);
    const rutasOpts = ["Todas", ...Array.from(new Set([...rutasPorColor.map((r) => r.nombre).filter(Boolean), ...rutasDesdeFlotilla])).sort((a,b)=>a.localeCompare(b,'es'))];
    const rutaGpsValida = rutasOpts.includes(filtroRutaGps) ? filtroRutaGps : "Todas";

    const unidadesMapa = flotilla.filter((u) => {
      const id = u.id || "";
      if (id.startsWith("color_")) return false;
      if (u.tipo === "ruta" || u.tipo === "color") return false;
      const lat = u.lat ?? u.coordenadas?.lat;
      const lng = u.lng ?? u.coordenadas?.lng;
      const tieneCoords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
      const ua = u.ultimaActualizacion || u.timestamp || 0;
      const reciente = ua && (ahora - ua) < 15 * 60 * 1000;
      if (!tieneCoords || !reciente) return false;
      const colorU = String(u.color || "").trim().toLowerCase();
      const rutaU = u.rutaActual || u.ruta || "";
      const matchC = filtroColorGps === "Todos" || colorU === filtroColorGps.toLowerCase();
      const matchR = rutaGpsValida === "Todas" || rutaU === rutaGpsValida;
      return matchC && matchR;
    });

    const colorHexMap = {
      azul:"#3B82F6", verde:"#22C55E", rojo:"#EF4444", amarillo:"#FACC15", naranja:"#FB923C",
      dorado:"#D6AD36", cafe:"#8B5E3C", "café":"#8B5E3C", blanco:"#E5E7EB", gris:"#9CA3AF", morado:"#A855F7"
    };
    COLORES_POR_DEFECTO.forEach((c) => { if (c?.nombre && c?.hex) colorHexMap[String(c.nombre).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")] = c.hex; });
    (coloresCustom || []).forEach((c) => { if (c?.nombre && c?.hex) colorHexMap[String(c.nombre).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")] = c.hex; });

    const markers = unidadesMapa.map((u) => {
      const ua = Number(u.ultimaActualizacion || u.timestamp || 0);
      const stale = !ua || (ahora - ua) > 5 * 60 * 1000;
      const colorName = String(u.color || "").trim();
      const colorKey = colorName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
      const colorHex = colorHexMap[colorKey] || "#D6AD36";
      return {
        id: u.id,
        lat: Number(u.lat ?? u.coordenadas?.lat),
        lng: Number(u.lng ?? u.coordenadas?.lng),
        unidad: u.unidad || u.id,
        matricula: u.matricula || unidadesGestion.find((x)=>x.id===u.id)?.matricula || "Pendiente de matrícula",
        ruta: u.rutaActual || u.ruta || "Sin ruta",
        color: colorName || "N/A",
        colorHex,
        estado: u.estado || "N/A",
        chofer: u.chofer || "No disponible",
        ua,
        stale,
        sinSenal: stale,
      };
    });

    const enMovimiento = markers.filter((m) => m.estado === "En movimiento").length;
    const detenidas = markers.filter((m) => m.estado !== "En movimiento").length;
    const sinConexion = flotilla.filter((u) => {
      const id = u.id || "";
      if (id.startsWith("color_")) return false;
      if (!/^unidad_\d+$/i.test(id)) return false;
      const ua = u.ultimaActualizacion || u.timestamp || 0;
      return !ua || (ahora - ua) > 15 * 60 * 1000;
    }).length;
    const ultimaGpsMs = (Array.isArray(flotilla) ? flotilla : []).reduce((max, u) => {
      const ua = Number(u?.ultimaActualizacion || u?.timestamp || 0);
      return ua > max ? ua : max;
    }, 0);

    return { coloresOpts, rutasOpts, rutaGpsValida, markers, mapBaseHtml: MAP_BASE_HTML, enMovimiento, detenidas, sinConexion, ultimaGpsMs };
  }, [ahora, flotilla, rutas, unidadesGestion, filtroColorGps, filtroRutaGps, coloresCustom]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const wv = gpsWebViewRef.current;
    if (!wv?.injectJavaScript) return;
    try {
      wv.injectJavaScript(`window.postMessage({type:'markers',markers:${JSON.stringify(gpsData.markers || [])}},'*'); true;`);
    } catch {}
  }, [gpsData.markers]);

  if (!fontsLoaded) return null;

  const navItems = [
    { id: "inicio", label: "Inicio", icon: Home },
    { id: "unidades", label: "Unidades", icon: BusFront },
    { id: "choferes", label: "Conductores", icon: Users },
    { id: "rutas", label: "Rutas y colores", icon: Route },
    { id: "gps", label: "Monitoreo GPS", icon: MapPin },
    { id: "turnos", label: "Turnos", icon: History },
    { id: "reportes", label: "Reportes", icon: ClipboardList },
  ];

  const fechaActual = new Date().toLocaleDateString("es-MX", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const firebaseEstado = db ? "Conectado" : "Sin conexión";
  const ultimaGpsMs = gpsData?.ultimaGpsMs || 0;
  const ultimaGpsTexto = ultimaGpsMs ? new Date(ultimaGpsMs).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Sin datos GPS";

  // Helpers
  const copiarTexto = async (txt) => {
    const t = String(txt || "");
    try { if (Platform.OS === "web" && navigator?.clipboard?.writeText) { await navigator.clipboard.writeText(t); return true; } } catch {}
    try { const { Clipboard: CB } = require("react-native"); CB?.setString?.(t); return true; } catch {}
    return false;
  };

  const confirm = (title, msg, onOk) => {
    if (Platform.OS === "web") {
      const ok = typeof window !== "undefined" ? window.confirm(`${title}\n\n${msg}`) : false;
      if (ok) onOk();
      return;
    }
    Alert.alert(title, msg, [{ text: "Cancelar", style: "cancel" }, { text: "Confirmar", style: "destructive", onPress: onOk }]);
  };

  // CRUD Unidades
  const generarNipUnico = async (excluirId = null) => {
    const usados = new Set(unidadesGestion.filter((u) => u.id !== excluirId && u.nip).map((u) => String(u.nip)));
    const getRand = (arr) => {
      if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(arr);
      if (typeof getRandomValuesExpo === 'function') return getRandomValuesExpo(arr);
      throw new Error("Crypto seguro no disponible.");
    };
    for (let i = 0; i < 200; i++) {
      const rnd = new Uint16Array(1);
      getRand(rnd);
      const nip = String(rnd[0] % 10000).padStart(4, "0");
      if (!usados.has(nip)) return nip;
    }
    throw new Error("No se pudo generar un NIP único.");
  };

  const saveUnit = async () => {
    const f = unitForm;
    const numUnidad = (f.numeroUnidad || f.numeroEconomico || "").trim();
    if (!numUnidad || !f.matricula.trim()) return Alert.alert("Atención", "Número de unidad y matrícula son obligatorios.");
    const dupMat = unidadesGestion.find((u) => u.matricula?.toLowerCase() === f.matricula.trim().toLowerCase() && u.id !== editingUnit?.id);
    if (dupMat) return Alert.alert("Error", "La matrícula ya existe.");
    const dupEco = unidadesGestion.find((u) => (u.numeroUnidad||u.numeroEconomico||u.id||"").toLowerCase() === numUnidad.toLowerCase() && u.id !== editingUnit?.id);
    if (dupEco) return Alert.alert("Error", "El número de unidad ya existe.");
    setSavingUnit(true);
    try {
      const numUnidad = (f.numeroUnidad || f.numeroEconomico || "").trim();
      const id = editingUnit?.id || (/^\d+$/.test(numUnidad) ? `unidad_${numUnidad.padStart(2,'0')}` : (/^unidad_\d+$/i.test(numUnidad) ? numUnidad.toLowerCase() : numUnidad.toLowerCase().replace(/[^a-z0-9]+/g, "-")));
      const nip = editingUnit?.nip || await generarNipUnico(editingUnit?.id);
      const payload = {
        ...f,
        id,
        nip,
        numeroUnidad: numUnidad,
        numeroEconomico: numUnidad, // compatibilidad
        matricula: f.matricula.trim().toUpperCase(),
        capacidad: Number(f.capacidad) || 0,
        anio: Number(f.anio) || 0,
        fechaRegistro: editingUnit?.fechaRegistro || Date.now(),
        actualizadoEn: Date.now(),
      };
      // Guardar unidades administrativas en flotilla_global_v2 para no depender
      // de la colección unidades_*, que puede estar bloqueada por reglas.
      await setDoc(doc(db, "flotilla_global_v2", id), { ...payload, _fuente: "admin_unidades", correoTransporte: payload.correoTransporte || ADMIN_EMAIL, empresaTransporte: payload.empresaTransporte || payload.empresa || "Sindicato Alianza" }, { merge: true });
      setShowUnitForm(false); setEditingUnit(null); setUnitForm(emptyUnit());
      if (!editingUnit) {
        setNipModal({ numeroUnidad: payload.numeroUnidad, matricula: payload.matricula, nip });
      } else {
        Alert.alert("Éxito", "Unidad actualizada correctamente.");
      }
    } catch (e) { Alert.alert("Error", e?.message || "No se pudo guardar."); }
    finally { setSavingUnit(false); }
  };

  const deleteUnit = async (u) => {
    confirm("Retirar unidad", `Retirar ${u.numeroUnidad || u.numeroEconomico || u.id} sin borrar documentos Firebase?`, async () => {
      try {
        await setDoc(doc(db, "flotilla_global_v2", u.id), {
          estado: "Fuera de servicio",
          retirada: true,
          retiradaEn: Date.now(),
        }, { merge: true });
      } catch (e) { Alert.alert("Error", e?.message || "No se pudo retirar la unidad."); }
    });
  };

  // CRUD Choferes (complementa registro existente)
  const saveChoferEdit = async () => {
    if (!editingChofer) return;
    setSavingChofer(true);
    try {
      await updateDoc(doc(db, "usuarios_choferes", editingChofer.id), {
        nombre: choferForm.nombre.trim(),
        curp: choferForm.curp.trim().toUpperCase(),
        activo: !!choferForm.activo,
        actualizadoEn: Date.now(),
      });
      setShowChoferForm(false); setEditingChofer(null);
    } catch (e) { Alert.alert("Error", e?.message || "No se pudo guardar."); }
    finally { setSavingChofer(false); }
  };

  const registrarChofer = async () => {
    const f = choferForm;
    if (!f.folio.trim() || !f.nombre.trim() || !f.curp.trim() || !f.email.trim()) return Alert.alert("Atención", "Completa todos los campos.");
    const folio = f.folio.trim();
    const tempPassword = `bio${folio}`;
    if (tempPassword.length < 6) return Alert.alert("Atención", "El folio debe generar una contraseña temporal válida.");
    setSavingChofer(true);
    try {
      // Crear la credencial en una app secundaria sin cerrar la sesión admin.
      const primaryApp = getApps()[0];
      const secondaryApp = getApps().find((a) => a.name === "secondary") || initializeApp(primaryApp?.options || {}, "secondary");
      const secondaryAuth = getAuth(secondaryApp);

      const cred = await createUserWithEmailAndPassword(secondaryAuth, f.email.trim(), tempPassword);
      const payload = {
        uid: cred.user.uid, folio, email: f.email.trim(), nombre: f.nombre.trim(),
        curp: f.curp.trim().toUpperCase(), role: "chofer", activo: true,
        unidadAsignada: f.unidadAsignada || "", rutaAsignada: f.rutaAsignada || "",
        mustChangePassword: true, timestamp: Date.now(),
      };
      try {
        await setDoc(doc(db, "usuarios_choferes", cred.user.uid), payload);
      } catch (e1) {
        console.log("usuarios_choferes write failed, fallback usuarios:", e1?.code || e1?.message);
        await setDoc(doc(db, "usuarios", cred.user.uid), payload);
      }
      await secondaryAuth.signOut();
      Alert.alert("Conductor registrado", `Cuenta creada correctamente. Contraseña temporal: ${tempPassword}. El conductor deberá cambiarla en su primer inicio de sesión.`);
      setChoferForm({ folio: "", nombre: "", curp: "", email: "", activo: true, unidadAsignada: "", rutaAsignada: "" });
      setShowChoferForm(false);
    } catch (e) {
      let msg = e?.code ? `${e.code}` : (e?.message || "Error al registrar chofer.");
      if (e.code === "auth/email-already-in-use") msg = "El correo ya está registrado.";
      else if (e.code === "auth/invalid-email") msg = "Correo inválido.";
      else if (e.code === "auth/weak-password") msg = "La contraseña temporal no cumple los requisitos de seguridad.";
      else if (e.code === "permission-denied") msg = "Sin permisos para guardar el chofer en Firestore.";
      Alert.alert("Error", msg);
      console.log("registrarChofer error:", e?.code, e?.message, e);
    } finally { setSavingChofer(false); }
  };

  // CRUD Rutas (admin)
  const saveRuta = async () => {
    if (!rutaForm.nombre.trim()) return Alert.alert("Atención", "Nombre requerido.");
    setSavingRuta(true);
    try {
      const id = rutaForm.id || rutaForm.nombre.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
      await setDoc(doc(db, col("rutas_admin"), id), { ...rutaForm, id, nombre: rutaForm.nombre.trim(), actualizadoEn: Date.now() }, { merge: true });
      setShowRutaForm(false); setRutaForm({ id: "", nombre: "", color: "Azul", activa: true });
    } catch (e) { Alert.alert("Error", e?.message || "No se pudo guardar ruta."); }
    finally { setSavingRuta(false); }
  };

  // Docs
  const saveDoc = async () => {
    if (!docForm.unidadId || !docForm.tipo) return Alert.alert("Atención", "Unidad y tipo requeridos.");
    setSavingDoc(true);
    try {
      const id = `${docForm.unidadId}-${docForm.tipo}`.toLowerCase().replace(/[^a-z0-9]+/g,"-");
      await setDoc(doc(db, col("documentos_unidades"), id), { ...docForm, id, actualizadoEn: Date.now() }, { merge: true });
      setShowDocForm(false); setDocForm({ unidadId: "", tipo: "Tarjeta de circulación", vencimiento: "", archivo: "", notas: "" });
    } catch (e) { Alert.alert("Error", e?.message || "No se pudo guardar."); }
    finally { setSavingDoc(false); }
  };

  // UI components
  const StatCard = ({ icon: Icon, value, label, color = "#D6AD36" }) => (
    <View style={styles.statCard}>
      <View style={[styles.statIconBox, { backgroundColor: `${color}1F` }]}><Icon size={22} color={color} /></View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );

  const Sidebar = (
    <View style={styles.sidebar}>
      <View style={styles.sidebarHeader}>
        <Logo width={40} />
        <View style={{ marginLeft: 10 }}>
          <Text style={styles.sidebarTitle}>BioTransit</Text>
          <Text style={styles.sidebarSubtitle}>Sistema de administración</Text>
        </View>
      </View>
      <ScrollView style={styles.sidebarNav} showsVerticalScrollIndicator={false}>
        {navItems.map((item) => {
          const Icon = item.icon; const activo = tabActiva === item.id;
          return (
            <TouchableOpacity key={item.id} style={[styles.navItem, activo && styles.navItemActivo]}
              onPress={() => { setTabActiva(item.id); setDrawerVisible(false); }} activeOpacity={0.7}>
              {activo && <View style={styles.navIndicator} />}
              <Icon size={20} color={activo ? "#D6AD36" : "#9CA3AF"} />
              <Text style={[styles.navText, activo && styles.navTextActivo]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={styles.sidebarFooter}>
        <View style={styles.adminInfo}>
          <View style={styles.adminAvatar}><Text style={styles.adminAvatarText}>{(user?.email || "A").charAt(0).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.adminName}>Administrador</Text>
            <Text style={styles.adminEmail}>{user?.email || "admin"}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={onLogout} activeOpacity={0.8}>
          <LogOut size={16} color="#EF4444" /><Text style={styles.logoutText}>Cerrar sesión</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  // ---- Renders por sección ----
  const renderInicio = () => (
    <View>
      <Text style={styles.sectionTitle}>Panel de administración</Text>
      <Text style={styles.sectionSubtitle}>Bienvenido al centro de control de BioTransit.</Text>
      <View style={styles.statsRow}>
        <StatCard icon={BusFront} value={(unidadesGestionEfectivas || []).length} label="Unidades registradas" />
        <StatCard icon={Users} value={choferesActivos.length} label="Conductores activos" />
        <StatCard icon={UserPlus} value={(choferesTrabajando || []).length} label="Conductores trabajando" color="#22C55E" />
      </View>
      <Text style={styles.sectionTitle}>Seguimiento de unidades</Text>
      <Text style={styles.sectionSubtitle}>Monitorea las unidades activas en tiempo real.</Text>
      {(unidadesEnRuta || []).length === 0 ? (
        <View style={styles.emptyState}><BusFront size={48} color="#9CA3AF" /><Text style={styles.emptyTitle}>No hay unidades en movimiento</Text><Text style={styles.emptyDesc}>Cuando un chofer inicie su recorrido, su unidad aparecerá aquí.</Text></View>
      ) : (unidadesEnRuta || []).slice(0,5).map((u) => (
        <View key={u.id} style={styles.card}>
          <View style={styles.cardHeader}><BusFront size={20} color="#D6AD36" /><Text style={styles.cardTitle}>{u.unidad || u.id} - {u.rutaActual || u.ruta || "Sin ruta"}</Text></View>
          <Text style={styles.cardInfo}>Conductor: {u.chofer || "No disponible"}</Text>
          <Text style={styles.cardInfo}>Última actualización: {u.ultimaActualizacion ? new Date(u.ultimaActualizacion).toLocaleString() : "N/A"}</Text>
        </View>
      ))}
    </View>
  );

  const renderUnidades = () => {
    const filtradas = (unidadesGestionEfectivas || []).filter((u) => {
      const q = busquedaUnidad.toLowerCase();
      return !q || (u.numeroUnidad||u.numeroEconomico||u.id||"").toLowerCase().includes(q) || (u.matricula||"").toLowerCase().includes(q);
    });
    return (
      <View>
        <View style={styles.rowBetween}><View style={{flex:1}}><Text style={styles.sectionTitle}>Gestión de unidades</Text><Text style={styles.sectionSubtitle}>Registro y control de la flota.</Text></View>
          <TouchableOpacity style={styles.smallBtn} onPress={() => { setEditingUnit(null); setUnitForm(emptyUnit()); setShowUnitForm(true); }}><Plus size={16} color="#0B0D0F" /><Text style={styles.smallBtnText}>Nueva</Text></TouchableOpacity>
        </View>
        <View style={styles.searchRow}><Search size={16} color="#9CA3AF" /><TextInput style={styles.searchInput} value={busquedaUnidad} onChangeText={setBusquedaUnidad} placeholder="Buscar por número de unidad o matrícula" placeholderTextColor="#6B7280" /></View>

        {/* Encabezado tabla simple */}
        <View style={[styles.card, { paddingVertical: 10 }]}>
          <View style={{ flexDirection:'row', gap:8 }}>
            <Text style={[styles.cardInfo, { flex:1, color:'#D6AD36', fontWeight:'bold' }]}>Unidad</Text>
            <Text style={[styles.cardInfo, { flex:1, color:'#D6AD36', fontWeight:'bold' }]}>Matrícula</Text>
            <Text style={[styles.cardInfo, { width:104, color:'#D6AD36', fontWeight:'bold', textAlign:'right' }]}>Acciones</Text>
          </View>
        </View>

        {filtradas.length === 0 ? <Text style={styles.emptyText}>No hay unidades.</Text> : filtradas.map((u) => (
          <View key={u.id} style={styles.card}>
            <View style={{ flexDirection:'row', gap:8, alignItems:'center' }}>
              <Text style={[styles.cardInfo, { flex:1, color:'#F5F5F5' }]}>{nombreDeUnidad(u.id) || u.numeroUnidad || u.numeroEconomico || u.id}</Text>
              <Text style={[styles.cardInfo, { flex:1 }]}>{u.matricula || "Pendiente de matrícula"}</Text>
              <View style={{ width:104, flexDirection:'row', justifyContent:'flex-end', gap:6 }}>
                <TouchableOpacity style={styles.iconBtn} onPress={() => { setEditingUnit(u); setUnitForm({ ...emptyUnit(), ...u, numeroEconomico: u.numeroUnidad || u.numeroEconomico || u.id }); setShowUnitForm(true); }}><Edit2 size={14} color="#D6AD36" /></TouchableOpacity>
                <TouchableOpacity style={styles.iconBtn} onPress={() => setNipView(u)}><Eye size={14} color="#D6AD36" /></TouchableOpacity>
              </View>
            </View>
          </View>
        ))}

        {showUnitForm ? (<Modal visible transparent animationType="fade" onRequestClose={() => setShowUnitForm(false)}>
          <View style={styles.modalOverlay}><View style={styles.modalCard}>
            <View style={styles.rowBetween}><Text style={styles.modalTitle}>{editingUnit ? "Editar unidad" : "Nueva unidad"}</Text><TouchableOpacity onPress={() => setShowUnitForm(false)}><X size={20} color="#9CA3AF" /></TouchableOpacity></View>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>Número de unidad</Text>
              <TextInput style={styles.input} value={String(unitForm.numeroUnidad ?? unitForm.numeroEconomico ?? "")} onChangeText={(v)=>setUnitForm(p=>({...p,numeroUnidad:v, numeroEconomico:v}))} placeholder="Ej. 01" placeholderTextColor="#6B7280" />
              <Text style={styles.label}>Matrícula / Placas</Text>
              <TextInput style={styles.input} value={String(unitForm.matricula ?? "")} onChangeText={(v)=>setUnitForm(p=>({...p,matricula:v}))} placeholder="Ej. DGC-123-A" placeholderTextColor="#6B7280" autoCapitalize="characters" />
              <Text style={styles.label}>NIP</Text>
              <View style={[styles.input, { justifyContent:'center' }]}>
                <Text style={{ color:'#D6AD36', fontWeight:'bold' }}>{editingUnit?.nip || "Se generará automáticamente"}</Text>
              </View>
            </ScrollView>
            <TouchableOpacity style={styles.actionBtn} onPress={saveUnit} disabled={savingUnit}>{savingUnit?<ActivityIndicator color="#fff"/>:<Text style={styles.actionBtnText}>GUARDAR</Text>}</TouchableOpacity>
          </View></View>
        </Modal>) : null}
      </View>
    );
  };

  const renderChoferes = () => {
    const filtrados = (choferesMerged || []).filter((c) => {
      const q = busquedaChofer.toLowerCase();
      return !q || (c.nombre||"").toLowerCase().includes(q) || (c.folio||"").toLowerCase().includes(q) || (c.email||"").toLowerCase().includes(q);
    });
    return (
      <View>
        <View style={styles.rowBetween}><View style={{flex:1}}><Text style={styles.sectionTitle}>Gestión de conductores</Text><Text style={styles.sectionSubtitle}>Registro y administración de choferes.</Text></View>
          <TouchableOpacity style={styles.smallBtn} onPress={() => { setEditingChofer(null); setChoferForm({ folio:"",nombre:"",curp:"",email:"",activo:true,unidadAsignada:"",rutaAsignada:"" }); setShowChoferForm(true); }}><Plus size={16} color="#0B0D0F" /><Text style={styles.smallBtnText}>Nuevo</Text></TouchableOpacity>
        </View>
        <View style={styles.searchRow}><Search size={16} color="#9CA3AF" /><TextInput style={styles.searchInput} value={busquedaChofer} onChangeText={setBusquedaChofer} placeholder="Buscar por nombre, folio o correo" placeholderTextColor="#6B7280" /></View>

        {filtrados.length === 0 ? <Text style={styles.emptyText}>No hay choferes.</Text> : filtrados.map((c) => (
          <View key={c.id} style={styles.card}>
            <View style={styles.cardHeader}><Users size={20} color="#D6AD36" /><Text style={styles.cardTitle}>{c.nombre || "Sin nombre"}</Text></View>
            <Text style={styles.cardInfo}>Folio: {c.folio || "N/A"} · CURP: {c.curp || "N/A"}</Text>
            <Text style={styles.cardInfo}>Email: {c.email || "N/A"}</Text>
            <Text style={styles.cardInfo}>Estado: {(c.activo === false || c.activo === "false") ? "Inactivo" : "Activo"}</Text>
            {(c.activo === false || c.activo === "false") && c.motivoInactividad ? <Text style={[styles.cardInfo, { color: "#F59E0B" }]}>Motivo: {c.motivoInactividad}</Text> : null}
            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => { setEditingChofer(c); setChoferForm({ folio:c.folio||"",nombre:c.nombre||"",curp:c.curp||"",email:c.email||"",activo:c.activo!==false,unidadAsignada:c.unidadAsignada||"",rutaAsignada:c.rutaAsignada||"" }); setShowChoferForm(true); }}><Edit2 size={16} color="#D6AD36" /></TouchableOpacity>
                            <TouchableOpacity
                style={[styles.iconBtn, (c.activo !== false && c.activo !== "false") && { opacity: 0.45 }]}
                disabled={c.activo !== false && c.activo !== "false"}
                onPress={() => {
                  confirm("Reactivar conductor", `¿Reactivar la cuenta de ${c.nombre || c.email}?`, async () => {
                    try {
                      const docId = String(c.uid || c.id || '').trim();
                      if (!docId) { Alert.alert('Error', 'No se encontró el ID real del conductor.'); return; }
                      const fecha = Date.now();
                      const prevHist = Array.isArray(c.historialInactividad) ? c.historialInactividad : [];
                      const payload = {
                        activo: true,
                        motivoInactividad: "",
                        fechaReactivacion: fecha,
                        adminReactivacion: user?.email || "admin",
                        historialInactividad: [...prevHist, { tipo: "reactivacion", fecha, admin: user?.email || "admin" }],
                        actualizadoEn: fecha,
                      };
                      try {
                        await updateDoc(doc(db, "usuarios_choferes", docId), payload);
                      } catch (e1) {
                        if (String(e1?.code || '').includes('not-found') || String(e1?.message || '').toLowerCase().includes('no document')) {
                          await updateDoc(doc(db, "usuarios", docId), payload);
                        } else {
                          throw e1;
                        }
                      }
                      localChoferUpdatesRef.current[docId] = { activo: true, motivoInactividad: "", ts: fecha };
                      const aplicar = (x) => ((String(x?.uid || x?.id || '').trim() === docId) ? { ...x, activo: true, motivoInactividad: "" } : x);
                      setChoferes((prev) => prev.map(aplicar));
                      setChoferesLegacy((prev) => prev.map(aplicar));

                    } catch (e) {
                      const msg = e?.message || "No se pudo reactivar.";
                      if (Platform.OS === "web" && typeof window !== "undefined") window.alert(msg);
                      else Alert.alert("Error", msg);
                    }
                  });
                }}
              ><Check size={16} color="#22C55E" /></TouchableOpacity>
              <TouchableOpacity
                style={[styles.iconBtn, (c.activo === false || c.activo === "false") && { opacity: 0.45 }]}
                disabled={c.activo === false || c.activo === "false"}
                onPress={() => {
                  setMotivoInactividad("Incapacidad");
                  setMotivoOtro("");
                  setDeactivateModal({ chofer: c });
                }}
              ><X size={16} color="#EF4444" /></TouchableOpacity>
              
            </View>
          </View>
        ))}

        {showChoferForm ? (<Modal visible transparent animationType="fade" onRequestClose={() => setShowChoferForm(false)}>
          <View style={styles.modalOverlay}><View style={styles.modalCard}>
            <View style={styles.rowBetween}><Text style={styles.modalTitle}>{editingChofer ? "Editar conductor" : "Registrar conductor"}</Text><TouchableOpacity onPress={() => setShowChoferForm(false)}><X size={20} color="#9CA3AF" /></TouchableOpacity></View>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {!editingChofer && <><Text style={styles.label}>Folio</Text><TextInput style={styles.input} value={choferForm.folio} onChangeText={(v)=>setChoferForm(p=>({...p,folio:v}))} placeholder="Folio" placeholderTextColor="#6B7280" /></>}
              <Text style={styles.label}>Nombre completo</Text><TextInput style={styles.input} value={choferForm.nombre} onChangeText={(v)=>setChoferForm(p=>({...p,nombre:v}))} placeholder="Nombre" placeholderTextColor="#6B7280" />
              <Text style={styles.label}>CURP</Text><TextInput style={styles.input} value={choferForm.curp} onChangeText={(v)=>setChoferForm(p=>({...p,curp:v}))} placeholder="CURP" placeholderTextColor="#6B7280" autoCapitalize="characters" />
              {!editingChofer && <><Text style={styles.label}>Correo</Text><TextInput style={styles.input} value={choferForm.email} onChangeText={(v)=>setChoferForm(p=>({...p,email:v}))} placeholder="correo@ejemplo.com" placeholderTextColor="#6B7280" autoCapitalize="none" /></>}
            </ScrollView>
            <TouchableOpacity style={styles.actionBtn} onPress={editingChofer ? saveChoferEdit : registrarChofer} disabled={savingChofer}>{savingChofer?<ActivityIndicator color="#fff"/>:<Text style={styles.actionBtnText}>{editingChofer?"GUARDAR":"REGISTRAR"}</Text>}</TouchableOpacity>
          </View></View>
        </Modal>) : null}
      </View>
    );
  };

  const renderRutas = () => {
    const rutasFlotillaMap = new Map();
    (flotilla || []).forEach((f) => {
      const id = String(f?.id || "");
      if (id.startsWith("color_")) return;
      const nombre = String(f?.rutaActual || f?.ruta || "").trim();
      if (!nombre || nombre === "Sin ruta") return;
      const color = String(f?.color || "Azul").trim();
      const key = nombre.toLowerCase();
      if (!rutasFlotillaMap.has(key)) rutasFlotillaMap.set(key, { id: nombre.toLowerCase().replace(/\s+/g, "-"), nombre, color, activa: true, _origen: "flotilla" });
    });
    const rutasAdminMap = new Map();
    (rutas || []).forEach((r) => { if (r?.nombre) rutasAdminMap.set(String(r.nombre).toLowerCase(), { ...r, _origen: "admin" }); });
    const rutasCompletas = [];
    rutasAdminMap.forEach((r) => rutasCompletas.push(r));
    rutasFlotillaMap.forEach((r, k) => { if (!rutasAdminMap.has(k)) rutasCompletas.push(r); });
    rutasCompletas.sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es'));
    const qRuta = busquedaRuta.toLowerCase().trim();
    const rutasFiltradas = rutasCompletas.filter((r) => {
      const matchQ = !qRuta || String(r.nombre||'').toLowerCase().includes(qRuta) || String(r.color||'').toLowerCase().includes(qRuta);
      const matchC = filtroColorRuta === 'Todos' || String(r.color||'').toLowerCase() === filtroColorRuta.toLowerCase();
      return matchQ && matchC;
    });

    const coloresSet = new Set();
    COLORES_POR_DEFECTO.forEach((c) => coloresSet.add(c.nombre));
    (coloresCustom || []).forEach((c) => { if (c?.nombre) coloresSet.add(String(c.nombre).trim()); });
    rutasCompletas.forEach((r) => { if (r?.color) coloresSet.add(String(r.color).trim()); });
    (flotilla || []).forEach((f) => { if (f?.color) coloresSet.add(String(f.color).trim()); });
    const coloresLista = Array.from(coloresSet).filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'));

    return (
      <View>
        <View style={styles.rowBetween}><View style={{flex:1}}><Text style={styles.sectionTitle}>Rutas y colores</Text></View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <TouchableOpacity style={styles.smallBtn} onPress={() => { setNuevoColor(''); setNuevoColorHex(''); setShowColorForm(true); }}><Plus size={16} color="#0B0D0F" /><Text style={styles.smallBtnText}>Nuevo color</Text></TouchableOpacity>
            <TouchableOpacity style={styles.smallBtn} onPress={() => { setRutaForm({id:"",nombre:"",color:"Azul",activa:true}); setShowRutaForm(true); }}><Plus size={16} color="#0B0D0F" /><Text style={styles.smallBtnText}>Nueva ruta</Text></TouchableOpacity>
          </View>
        </View>

        {showColorForm ? (() => {
          const coloresDisponiblesForm = [
            { nombre: 'Amarillo', hex: '#FACC15' }, { nombre: 'Azul', hex: '#3B82F6' },
            { nombre: 'Blanco', hex: '#F8FAFC' }, { nombre: 'Café', hex: '#8B5E3C' },
            { nombre: 'Dorado', hex: '#D6AD36' }, { nombre: 'Gris', hex: '#9CA3AF' },
            { nombre: 'Morado', hex: '#A855F7' }, { nombre: 'Naranja', hex: '#FB923C' },
            { nombre: 'Rojo', hex: '#EF4444' }, { nombre: 'Verde', hex: '#22C55E' },
            { nombre: 'Rosa', hex: '#EC4899' }, { nombre: 'Turquesa', hex: '#14B8A6' },
            { nombre: 'Cian', hex: '#06B6D4' }, { nombre: 'Lima', hex: '#84CC16' },
            { nombre: 'Índigo', hex: '#6366F1' }, { nombre: 'Coral', hex: '#F97316' },
          ].filter(c => !coloresLista.some(x => String(x).toLowerCase() === c.nombre.toLowerCase()));

          const nombreColor = String(nuevoColor || '').trim();
          const hexColor = String(nuevoColorHex || '').trim();
          const hexNormalizado = hexColor.startsWith('#') ? hexColor.toUpperCase() : (hexColor ? `#${hexColor.toUpperCase()}` : '');
          const hexValido = /^#[0-9A-F]{6}$/.test(hexNormalizado);
          const nombreDuplicado = !!nombreColor && coloresLista.some(c => String(c).toLowerCase() === nombreColor.toLowerCase());
          const puedeGuardar = !!nombreColor && hexValido && !nombreDuplicado && !savingColor;
          const previewHex = hexValido ? hexNormalizado : '#374151';

          const guardarColor = async () => {
            const nombre = nombreColor;
            const hex = hexNormalizado;
            if (!nombre) { Alert.alert('Atención', 'Escribe el nombre del color.'); return; }
            if (!hexValido) { Alert.alert('Atención', 'Ingresa un código HEX válido (ej. #1A73E8).'); return; }
            if (nombreDuplicado) { Alert.alert('Atención', 'Ese color ya está registrado.'); return; }
            setSavingColor(true);
            try {
              const id = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'') || ('color-' + Date.now());
              await setDoc(doc(db, col('colores_admin'), id), { id, nombre, hex, activo: true, creadoEn: Date.now(), actualizadoEn: Date.now() }, { merge: true });
              setNuevoColor(''); setNuevoColorHex(''); setShowColorForm(false);
            } catch (e) { Alert.alert('Error', e?.message || 'No se pudo guardar el color.'); }
            finally { setSavingColor(false); }
          };

          const content = (
            <View style={[styles.modalCard, { width: '100%', maxWidth: 560 }]}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={styles.modalTitle}>Agregar nuevo color</Text>
                  <Text style={{ color: '#9CA3AF', fontSize: 12, marginTop: 2 }}>Personaliza y previsualiza antes de guardar.</Text>
                </View>
                <TouchableOpacity onPress={() => setShowColorForm(false)} style={{ padding: 6 }}><X size={20} color="#9CA3AF" /></TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
                <Text style={[styles.cardInfo, { marginTop: 10, marginBottom: 6, color: '#D1D5DB', fontWeight: '600' }]}>Nombre del color</Text>
                <TextInput
                  style={[styles.input, { marginBottom: 4 }]}
                  value={nuevoColor}
                  onChangeText={setNuevoColor}
                  placeholder="Ej. Turquesa"
                  placeholderTextColor="#6B7280"
                />
                {nombreDuplicado ? <Text style={{ color: '#F87171', fontSize: 12, marginBottom: 10 }}>Este nombre ya está registrado.</Text> : <View style={{ marginBottom: 10 }} />}

                <Text style={[styles.cardInfo, { marginBottom: 8, color: '#D1D5DB', fontWeight: '600' }]}>Colores predeterminados</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {!coloresDisponiblesForm.length ? <Text style={styles.cardInfo}>No hay colores sugeridos disponibles.</Text> : coloresDisponiblesForm.map((c) => {
                    const selected = hexNormalizado === c.hex.toUpperCase();
                    return (
                      <TouchableOpacity
                        key={c.hex + c.nombre}
                        activeOpacity={0.85}
                        onPress={() => { setNuevoColorHex(c.hex); if (!String(nuevoColor || '').trim()) setNuevoColor(c.nombre); }}
                        style={{ width: '31%', minWidth: 96, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 14, backgroundColor: selected ? 'rgba(214,173,54,0.10)' : '#111417', borderWidth: 1.5, borderColor: selected ? '#D6AD36' : '#292F35', alignItems: 'center' }}
                      >
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.hex, borderWidth: 2, borderColor: selected ? '#D6AD36' : 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                          {selected ? <Check size={18} color={c.hex.toUpperCase() === '#F8FAFC' || c.hex.toUpperCase() === '#FACC15' ? '#111417' : '#FFFFFF'} /> : null}
                        </View>
                        <Text numberOfLines={1} style={{ color: selected ? '#F5F5F5' : '#D1D5DB', fontSize: 12, marginTop: 8, fontWeight: '700' }}>{c.nombre}</Text>
                        <Text style={{ color: '#9CA3AF', fontSize: 10, marginTop: 2 }}>{c.hex}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={{ marginTop: 18, padding: 14, borderRadius: 14, backgroundColor: '#111417', borderWidth: 1, borderColor: '#292F35' }}>
                  <Text style={{ color: '#D1D5DB', fontWeight: '600', marginBottom: 10 }}>Color personalizado</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: previewHex, borderWidth: 1, borderColor: '#3A4149', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                      {Platform.OS === 'web' ? React.createElement('input', {
                        type: 'color',
                        value: hexValido ? hexNormalizado : '#3B82F6',
                        onChange: (e) => setNuevoColorHex(String(e?.target?.value || '').toUpperCase()),
                        style: { width: 60, height: 60, border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' },
                        title: 'Seleccionar color',
                      }) : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 160 }}>
                      <Text style={{ color: '#9CA3AF', fontSize: 11, marginBottom: 4 }}>Código HEX</Text>
                      <TextInput
                        style={[styles.input, { marginBottom: 0 }]}
                        value={nuevoColorHex}
                        onChangeText={(v) => {
                          const raw = String(v || '').trim().toUpperCase();
                          const next = raw && !raw.startsWith('#') ? `#${raw}` : raw;
                          setNuevoColorHex(next.slice(0, 7));
                        }}
                        placeholder="#1A73E8"
                        placeholderTextColor="#6B7280"
                        autoCapitalize="characters"
                        maxLength={7}
                      />
                    </View>
                  </View>
                  {!hexColor ? <Text style={{ color: '#9CA3AF', fontSize: 12, marginTop: 8 }}>Puedes elegir un color visualmente o escribir su HEX.</Text> : null}
                  {!!hexColor && !hexValido ? <Text style={{ color: '#F87171', fontSize: 12, marginTop: 8 }}>HEX inválido. Usa formato #RRGGBB.</Text> : null}
                </View>

                <View style={{ marginTop: 18, padding: 14, borderRadius: 14, backgroundColor: '#0F1317', borderWidth: 1, borderColor: '#292F35' }}>
                  <Text style={{ color: '#D1D5DB', fontWeight: '600', marginBottom: 10 }}>Vista previa en ruta</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ width: 14, height: 52, borderRadius: 8, backgroundColor: previewHex }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: '#F5F5F5', fontWeight: '700', fontSize: 15 }}>{nombreColor || 'Nombre de ruta'}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                        <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
                          <Text style={{ color: '#D1D5DB', fontSize: 11 }}>{nombreColor || 'Color'}</Text>
                        </View>
                        <Text style={{ color: '#9CA3AF', fontSize: 12 }}>{hexValido ? hexNormalizado : 'HEX no definido'}</Text>
                      </View>
                    </View>
                    <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: previewHex, opacity: 0.25, borderWidth: 1, borderColor: previewHex }} />
                  </View>
                </View>
              </ScrollView>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#374151' }]} onPress={() => { setNuevoColor(''); setNuevoColorHex(''); setShowColorForm(false); }}>
                  <Text style={styles.actionBtnText}>CANCELAR</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, { flex: 1, opacity: puedeGuardar ? 1 : 0.45 }]} disabled={!puedeGuardar} onPress={guardarColor}>
                  <Text style={styles.actionBtnText}>{savingColor ? 'GUARDANDO...' : 'AGREGAR COLOR'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          );

          return Platform.OS === 'web'
            ? <View style={styles.selectOverlayFixed}>{content}</View>
            : <Modal visible transparent animationType="fade" onRequestClose={() => setShowColorForm(false)}><View style={styles.modalOverlay}>{content}</View></Modal>;
        })() : null}

        <Text style={[styles.cardTitle, { marginBottom: 8 }]}>Rutas registradas</Text>
        <View style={styles.searchRow}><Search size={16} color="#9CA3AF" /><TextInput style={styles.searchInput} value={busquedaRuta} onChangeText={setBusquedaRuta} placeholder="Buscar ruta o color..." placeholderTextColor="#6B7280" /></View>
        <View style={{ marginBottom: 12 }}>
          <Text style={styles.label}>Filtrar por color</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={styles.filterRow}>
            {["Todos", ...coloresLista].map((c) => (
              <TouchableOpacity key={c} style={[styles.chip, filtroColorRuta===c && styles.chipActive]} onPress={() => setFiltroColorRuta(c)}>
                <Text style={[styles.chipText, filtroColorRuta===c && styles.chipTextActive]}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View></ScrollView>
        </View>
        {rutasFiltradas.length === 0 ? <Text style={styles.emptyText}>No hay rutas para los filtros seleccionados.</Text> : rutasFiltradas.map((r) => (
          <View key={r.id || r.nombre} style={styles.card}>
            <View style={styles.cardHeader}><Route size={20} color="#D6AD36" /><Text style={styles.cardTitle}>{r.nombre}</Text></View>
            <Text style={styles.cardInfo}>Color: {r.color || "N/A"} - Estado: {r.activa === false ? "Inactiva" : "Activa"}{r._origen === "flotilla" ? " - Detectada en flotilla" : ""}</Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => { setRutaForm({ id: r._origen === 'admin' ? r.id : '', nombre: r.nombre || '', color: r.color || 'Azul', activa: r.activa !== false }); setShowRutaForm(true); }}><Edit2 size={16} color="#D6AD36" /></TouchableOpacity>
            </View>
          </View>
        ))}

        {showRutaForm ? (Platform.OS === 'web' ? (
<View style={Platform.OS === 'web' ? styles.selectOverlayFixed : styles.modalOverlay}><View style={styles.modalCard}>
            <View style={styles.rowBetween}><Text style={styles.modalTitle}>{rutaForm.id ? "Editar ruta" : "Nueva ruta"}</Text><TouchableOpacity onPress={() => setShowRutaForm(false)}><X size={20} color="#9CA3AF" /></TouchableOpacity></View>
            <Text style={styles.label}>Nombre</Text><TextInput style={styles.input} value={rutaForm.nombre} onChangeText={(v)=>setRutaForm(p=>({...p,nombre:v}))} placeholder="Nombre de ruta" placeholderTextColor="#6B7280" />
            <Text style={styles.label}>Color</Text>
            <View style={styles.filterRow}>{[...COLORES_POR_DEFECTO.map(c=>c.nombre), ...(coloresCustom||[]).map(c=>c.nombre).filter(Boolean)].filter((v,i,a)=>a.findIndex(x=>String(x).toLowerCase()===String(v).toLowerCase())===i).map((nombre)=>(<TouchableOpacity key={nombre} style={[styles.chip, String(rutaForm.color).toLowerCase()===String(nombre).toLowerCase()&&styles.chipActive]} onPress={()=>setRutaForm(p=>({...p,color:nombre}))}><Text style={[styles.chipText, String(rutaForm.color).toLowerCase()===String(nombre).toLowerCase()&&styles.chipTextActive]}>{nombre}</Text></TouchableOpacity>))}</View>
            <TextInput style={styles.input} value={rutaForm.color} onChangeText={(v)=>setRutaForm(p=>({...p,color:v}))} placeholder="O escribe un color (ej. Morado)" placeholderTextColor="#6B7280" />
            <TouchableOpacity style={styles.actionBtn} onPress={saveRuta} disabled={savingRuta}>{savingRuta?<ActivityIndicator color="#fff"/>:<Text style={styles.actionBtnText}>GUARDAR</Text>}</TouchableOpacity>
          </View></View>
        ) : (
          <Modal visible transparent animationType="fade" onRequestClose={() => setShowRutaForm(false)}>
<View style={styles.modalOverlay}><View style={styles.modalCard}>
            <View style={styles.rowBetween}><Text style={styles.modalTitle}>{rutaForm.id ? "Editar ruta" : "Nueva ruta"}</Text><TouchableOpacity onPress={() => setShowRutaForm(false)}><X size={20} color="#9CA3AF" /></TouchableOpacity></View>
            <Text style={styles.label}>Nombre</Text><TextInput style={styles.input} value={rutaForm.nombre} onChangeText={(v)=>setRutaForm(p=>({...p,nombre:v}))} placeholder="Nombre de ruta" placeholderTextColor="#6B7280" />
            <Text style={styles.label}>Color</Text>
            <View style={styles.filterRow}>{[...COLORES_POR_DEFECTO.map(c=>c.nombre), ...(coloresCustom||[]).map(c=>c.nombre).filter(Boolean)].filter((v,i,a)=>a.findIndex(x=>String(x).toLowerCase()===String(v).toLowerCase())===i).map((nombre)=>(<TouchableOpacity key={nombre} style={[styles.chip, String(rutaForm.color).toLowerCase()===String(nombre).toLowerCase()&&styles.chipActive]} onPress={()=>setRutaForm(p=>({...p,color:nombre}))}><Text style={[styles.chipText, String(rutaForm.color).toLowerCase()===String(nombre).toLowerCase()&&styles.chipTextActive]}>{nombre}</Text></TouchableOpacity>))}</View>
            <TextInput style={styles.input} value={rutaForm.color} onChangeText={(v)=>setRutaForm(p=>({...p,color:v}))} placeholder="O escribe un color (ej. Morado)" placeholderTextColor="#6B7280" />
            <TouchableOpacity style={styles.actionBtn} onPress={saveRuta} disabled={savingRuta}>{savingRuta?<ActivityIndicator color="#fff"/>:<Text style={styles.actionBtnText}>GUARDAR</Text>}</TouchableOpacity>
          </View></View>
          </Modal>
        )) : null}
      </View>
    );
  };

  const renderGPS = () => {
    const { coloresOpts, rutasOpts, rutaGpsValida, markers, mapBaseHtml, enMovimiento, detenidas, sinConexion } = gpsData;
    const mapKey = "gps-" + markers.map(m=>m.id+":"+m.lat+","+m.lng+":"+m.ua).join("|");

    return (
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>Monitoreo GPS</Text>

        <View style={styles.gpsFiltersRow}>
          <View style={{ flex: 1, minWidth: 220 }}>
            <Text style={styles.label}>Color</Text>
            <TouchableOpacity style={styles.selectBox} onPress={() => { setGpsColorOpen(true); setGpsRutaOpen(false); }}>
              <Text style={styles.selectBoxText}>{filtroColorGps === "Todos" ? "Todos los colores" : filtroColorGps}</Text>
              <ChevronDown size={16} color="#D6AD36" />
            </TouchableOpacity>
            {gpsColorOpen ? (
              Platform.OS === "web" ? (
                <View style={styles.selectOverlayFixed}>
                  <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setGpsColorOpen(false)} />
                  <TouchableOpacity activeOpacity={1} onPress={(e)=>e?.stopPropagation?.()} style={styles.selectModalCard}>
                    <Text style={styles.selectModalTitle}>Seleccionar color</Text>
                    <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
                      {coloresOpts.map((c) => {
                        const label = c === "Todos" ? "Todos los colores" : c;
                        const active = filtroColorGps === c;
                        return (
                          <TouchableOpacity key={c} style={[styles.selectOption, active && styles.selectOptionActive]} onPress={() => { setFiltroColorGps(c); setFiltroRutaGps("Todas"); setUnidadGpsSeleccionada(null); setGpsColorOpen(false); }}>
                            <Text style={[styles.selectOptionText, active && styles.selectOptionTextActive]}>{label}</Text>
                            {active ? <Check size={14} color="#D6AD36" /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </TouchableOpacity>
                </View>
              ) : (
                <Modal visible transparent animationType="fade" onRequestClose={() => setGpsColorOpen(false)}>
                  <TouchableOpacity style={styles.selectOverlay} activeOpacity={1} onPress={() => setGpsColorOpen(false)}>
                    <TouchableOpacity activeOpacity={1} onPress={(e)=>e?.stopPropagation?.()} style={styles.selectModalCard}>
                      <Text style={styles.selectModalTitle}>Seleccionar color</Text>
                      <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
                        {coloresOpts.map((c) => {
                          const label = c === "Todos" ? "Todos los colores" : c;
                          const active = filtroColorGps === c;
                          return (
                            <TouchableOpacity key={c} style={[styles.selectOption, active && styles.selectOptionActive]} onPress={() => { setFiltroColorGps(c); setFiltroRutaGps("Todas"); setUnidadGpsSeleccionada(null); setGpsColorOpen(false); }}>
                              <Text style={[styles.selectOptionText, active && styles.selectOptionTextActive]}>{label}</Text>
                              {active ? <Check size={14} color="#D6AD36" /> : null}
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </TouchableOpacity>
                  </TouchableOpacity>
                </Modal>
              )
            ) : null}
          </View>

          <View style={{ flex: 1, minWidth: 220 }}>
            <Text style={styles.label}>Ruta</Text>
            <TouchableOpacity style={styles.selectBox} onPress={() => { setGpsRutaOpen(true); setGpsColorOpen(false); }}>
              <Text style={styles.selectBoxText}>{rutaGpsValida === "Todas" ? "Todas las rutas" : rutaGpsValida}</Text>
              <ChevronDown size={16} color="#D6AD36" />
            </TouchableOpacity>
            {gpsRutaOpen ? (
              Platform.OS === "web" ? (
                <View style={styles.selectOverlayFixed}>
                  <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setGpsRutaOpen(false)} />
                  <TouchableOpacity activeOpacity={1} onPress={(e)=>e?.stopPropagation?.()} style={styles.selectModalCard}>
                    <Text style={styles.selectModalTitle}>Seleccionar ruta</Text>
                    <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
                      {rutasOpts.map((r) => {
                        const label = r === "Todas" ? "Todas las rutas" : r;
                        const active = rutaGpsValida === r;
                        return (
                          <TouchableOpacity key={r} style={[styles.selectOption, active && styles.selectOptionActive]} onPress={() => { setFiltroRutaGps(r); setUnidadGpsSeleccionada(null); setGpsRutaOpen(false); }}>
                            <Text style={[styles.selectOptionText, active && styles.selectOptionTextActive]}>{label}</Text>
                            {active ? <Check size={14} color="#D6AD36" /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </TouchableOpacity>
                </View>
              ) : (
                <Modal visible transparent animationType="fade" onRequestClose={() => setGpsRutaOpen(false)}>
                  <TouchableOpacity style={styles.selectOverlay} activeOpacity={1} onPress={() => setGpsRutaOpen(false)}>
                    <TouchableOpacity activeOpacity={1} onPress={(e)=>e?.stopPropagation?.()} style={styles.selectModalCard}>
                      <Text style={styles.selectModalTitle}>Seleccionar ruta</Text>
                      <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
                        {rutasOpts.map((r) => {
                          const label = r === "Todas" ? "Todas las rutas" : r;
                          const active = rutaGpsValida === r;
                          return (
                            <TouchableOpacity key={r} style={[styles.selectOption, active && styles.selectOptionActive]} onPress={() => { setFiltroRutaGps(r); setUnidadGpsSeleccionada(null); setGpsRutaOpen(false); }}>
                              <Text style={[styles.selectOptionText, active && styles.selectOptionTextActive]}>{label}</Text>
                              {active ? <Check size={14} color="#D6AD36" /> : null}
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </TouchableOpacity>
                  </TouchableOpacity>
                </Modal>
              )
            ) : null}
          </View>
        </View>

        <View style={styles.mapContainer}>
          {Platform.OS === "web" ? (
            <MapErrorBoundary><WebMapEmbed html={mapBaseHtml} markers={markers} /></MapErrorBoundary>
          ) : WebViewComp ? (
            <WebViewComp
              ref={gpsWebViewRef}
              originWhitelist={["*"]}
              source={{ html: mapBaseHtml }}
              style={{ flex: 1, backgroundColor: "#111417" }}
              injectedJavaScript={`window.postMessage({type:'markers',markers:${JSON.stringify(markers)}},'*'); true;`}
              onLoadEnd={(e) => { try { e?.target?.injectJavaScript?.(`window.postMessage({type:'markers',markers:${JSON.stringify(markers)}},'*'); true;`); } catch {} }}
            />
          ) : (
            <View style={styles.mapFallback}><Text style={styles.emptyDesc}>Mapa no disponible en este entorno.</Text></View>
          )}
        </View>

      </View>
    );
  };

  const renderTurnos = () => {
    const getEstadoTurno = (h) => {
      const estado = String(h.estado || "").trim().toLowerCase();
      const fin = toTurnoMs(h.fin);
      if (estado === "finalizado" || estado === "finalizada" || estado === "cerrado" || estado === "cerrada" || fin) return "Finalizado";
      if ((estado === "en_curso" || estado === "activo" || estado === "en curso" || estado === "iniciado") && !fin) return "Activo";
      if ((estado === "en_curso" || estado === "activo" || estado === "en curso") && fin) return "Finalizado";
      return "Pendiente de cierre";
    };
    const q = busquedaTurno.toLowerCase().trim();
    const getUnidadId = (h) => h.unidadId || h.unidad || h.numeroUnidad || h.numeroEconomico || h.idUnidad || h.placa || "";
    const getUnidadGestion = (h) => {
      const id = normalizarTexto(getUnidadId(h));
      return unidadesGestion.find((u) => [u.id, u.numeroUnidad, u.numeroEconomico, u.placa, u.unidad].some((v) => normalizarTexto(v) === id)) || null;
    };
    const getMat = (h) => {
      const u = getUnidadGestion(h);
      return h.matricula || h.placaMatricula || h.placa || u?.matricula || u?.placa || "Pendiente de matrícula";
    };
    const getUnidad = (h) => {
      const u = getUnidadGestion(h);
      return h.unidadNombre || h.nombreUnidad || u?.numeroUnidad || u?.numeroEconomico || u?.nombreDeUnidad || nombreDeUnidad(getUnidadId(h)) || getUnidadId(h) || "N/A";
    };
    const getRuta = (h) => {
      const u = getUnidadGestion(h);
      return h.rutaNombre || h.rutaActual || h.ruta || u?.rutaAsignada || u?.rutaActual || u?.ruta || u?.nombre || "N/A";
    };
    const getColor = (h) => h.color || getUnidadGestion(h)?.color || "N/A";
    const getChofer = (h) => h.chofer || h.conductor || h.nombreChofer || h.conductorNombre || "N/A";

    const conductoresOpts = ["Todos", ...Array.from(new Set(historial.map(getChofer).filter((v) => v && v !== "N/A")))];
    const unidadesOpts = ["Todos", ...Array.from(new Set(historial.map(getUnidad).filter(Boolean)))];
    const matriculasOpts = ["Todos", ...Array.from(new Set(historial.map(getMat).filter(Boolean)))];
    const coloresOpts = ["Todos", ...Array.from(new Set(historial.map(getColor).filter((v) => v && v !== "N/A")))];
    const rutasOpts = ["Todas", ...Array.from(new Set(historial.map(getRuta).filter((v) => v && v !== "N/A")))];

    const filtrados = historial.filter((h) => {
      const estado = getEstadoTurno(h);
      const mat = getMat(h);
      const unidadNom = getUnidad(h);
      const rutaNom = getRuta(h);
      const color = getColor(h);
      const chofer = getChofer(h);
      const inicioMs = toTurnoMs(h.inicio || h.fechaInicio || h.timestamp || h.fecha);
      const fecha = inicioMs ? new Date(inicioMs).toISOString().slice(0,10) : "";
      const matchQ = !q || chofer.toLowerCase().includes(q) || unidadNom.toLowerCase().includes(q) || mat.toLowerCase().includes(q);
      const matchDesde = !filtroTurnoDesde || (fecha && fecha >= filtroTurnoDesde);
      const matchHasta = !filtroTurnoHasta || (fecha && fecha <= filtroTurnoHasta);
      const matchConductor = filtroTurnoConductor === "Todos" || normalizarTexto(chofer) === normalizarTexto(filtroTurnoConductor);
      const matchUnidad = filtroTurnoUnidad === "Todos" || normalizarTexto(unidadNom) === normalizarTexto(filtroTurnoUnidad);
      const matchMat = filtroTurnoMatricula === "Todos" || normalizarTexto(mat) === normalizarTexto(filtroTurnoMatricula);
      const matchColor = filtroTurnoColor === "Todos" || normalizarTexto(color) === normalizarTexto(filtroTurnoColor);
      const matchRuta = filtroTurnoRuta === "Todas" || normalizarTexto(rutaNom) === normalizarTexto(filtroTurnoRuta);
      const matchEstado = filtroTurnoEstado === "Todos" || estado === filtroTurnoEstado;
      return matchQ && matchDesde && matchHasta && matchConductor && matchUnidad && matchMat && matchColor && matchRuta && matchEstado;
    });

    const pageSize = Number.POSITIVE_INFINITY;
    const totalPages = 1;
    const paginaSegura = 1;
    const pageItems = filtrados;

    const formatDur = (h) => {
      const inicio = toTurnoMs(h.inicio || h.fechaInicio || h.timestamp || h.fecha);
      const fin = toTurnoMs(h.fin || h.fechaFin);
      if (!inicio || !fin) return "N/D";
      const mins = Math.max(0, Math.round((fin - inicio) / 60000));
      const hh = Math.floor(mins / 60);
      const mm = mins % 60;
      return hh > 0 ? `${hh}h ${mm}m` : `${mm}m`;
    };

    const estadoPill = (estado) => {
      const bg = estado === "Activo" ? "rgba(34,197,94,0.15)" : estado === "Finalizado" ? "rgba(214,173,54,0.15)" : "rgba(245,158,11,0.15)";
      const fg = estado === "Activo" ? "#22C55E" : estado === "Finalizado" ? "#D6AD36" : "#F59E0B";
      return <View style={[styles.estadoPill,{backgroundColor:bg}]}><Text style={[styles.estadoPillText,{color:fg}]}>{estado}</Text></View>;
    };

    return (
      <View>
        <Text style={styles.sectionTitle}>Control de turnos</Text>
        

        <View style={styles.statsRow}>
          <StatCard icon={History} value={historial.filter(h=>getEstadoTurno(h)==="Activo").length} label="Turnos activos" color="#22C55E" />
          <StatCard icon={Check} value={historial.filter(h=>getEstadoTurno(h)==="Finalizado").length} label="Turnos finalizados" />
        </View>

        <View style={styles.turnosToolbar}>
          <View style={[styles.searchRow, { flex: 2, minWidth: 220, marginBottom: 0 }]}>
            <Search size={16} color="#9CA3AF" />
            <TextInput style={styles.searchInput} value={busquedaTurno} onChangeText={(v)=>{setBusquedaTurno(v); setTurnosPagina(1);}} placeholder="Buscar conductor, unidad o matrícula" placeholderTextColor="#6B7280" />
          </View>
          <View style={{ flexDirection:'row', gap:8, flex: 1, minWidth: 280 }}>
            {Platform.OS === 'web' ? (
              <>
                {React.createElement('input', { type:'date', value:filtroTurnoDesde, onChange:(e)=>{setFiltroTurnoDesde(e.target.value); setTurnosPagina(1);}, style:{ flex:1, minWidth:130, height:42, backgroundColor:'#15191D', color:'#F5F5F5', border:'1px solid #3A4149', borderRadius:10, padding:'0 10px', fontSize:13, colorScheme:'dark' } })}
                {React.createElement('input', { type:'date', value:filtroTurnoHasta, onChange:(e)=>{setFiltroTurnoHasta(e.target.value); setTurnosPagina(1);}, style:{ flex:1, minWidth:130, height:42, backgroundColor:'#15191D', color:'#F5F5F5', border:'1px solid #3A4149', borderRadius:10, padding:'0 10px', fontSize:13, colorScheme:'dark' } })}
              </>
            ) : (
              <>
                <TextInput style={[styles.input, styles.dateInput, { flex:1 }]} value={filtroTurnoDesde} onChangeText={(v)=>{setFiltroTurnoDesde(v); setTurnosPagina(1);}} placeholder="Desde YYYY-MM-DD" placeholderTextColor="#6B7280" />
                <TextInput style={[styles.input, styles.dateInput, { flex:1 }]} value={filtroTurnoHasta} onChangeText={(v)=>{setFiltroTurnoHasta(v); setTurnosPagina(1);}} placeholder="Hasta YYYY-MM-DD" placeholderTextColor="#6B7280" />
              </>
            )}
          </View>
          <TouchableOpacity style={styles.filterToggleBtn} onPress={()=>setTurnosFiltrosAvanzados(v=>!v)}>
            <Filter size={16} color="#D6AD36" />
            <Text style={styles.filterToggleText}>{turnosFiltrosAvanzados ? "Ocultar filtros" : "Filtros avanzados"}</Text>
          </TouchableOpacity>
        </View>

        {turnosFiltrosAvanzados && (
          <View style={styles.advancedFilters}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ color: '#D6AD36', fontSize: 13, fontWeight: '700' }}>Filtros rápidos</Text>
              <TouchableOpacity onPress={() => { setFiltroTurnoEstado('Todos'); setFiltroTurnoConductor('Todos'); setFiltroTurnoRuta('Todas'); setTurnosPagina(1); }}>
                <Text style={{ color: '#9CA3AF', fontSize: 12 }}>Limpiar</Text>
              </TouchableOpacity>
            </View>
            {[
              ["Estado", filtroTurnoEstado, ["Todos","Activo","Finalizado","Pendiente de cierre"], setFiltroTurnoEstado],
              ["Conductor", filtroTurnoConductor, conductoresOpts, setFiltroTurnoConductor],
              ["Ruta", filtroTurnoRuta, rutasOpts, setFiltroTurnoRuta],
            ].map(([label, value, options, setter]) => (
              <View key={label} style={{ marginBottom: 8 }}>
                <Text style={styles.label}>{label}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={styles.filterRow}>
                  {options.map((o) => (<TouchableOpacity key={String(o)} style={[styles.chip, value===o && styles.chipActive]} onPress={()=>{setter(o); setTurnosPagina(1);}}><Text style={[styles.chipText, value===o && styles.chipTextActive]}>{String(o)}</Text></TouchableOpacity>))}
                </View></ScrollView>
              </View>
            ))}
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ width: "100%" }} contentContainerStyle={{ minWidth: 1400, flexGrow: 1 }}>
        <View style={[styles.tableWrap, { minWidth: 1400, width: "100%" }]}>
          <View style={styles.tableHeader}>
            {[["Unidad",110],["Matrícula",140],["Conductor",190],["Ruta",170],["Color",110],["Inicio",100],["Fin",100],["Duración",100],["Estado",140],["Acción",90]].map(([h,w]) => (
              <Text key={h} style={[styles.th, { width: w, flexGrow: 1, flexBasis: w }]}>{h}</Text>
            ))}
          </View>
          {pageItems.length === 0 ? (
            <View style={{ padding: 20 }}><Text style={styles.emptyText}>No hay turnos para los filtros seleccionados.</Text></View>
          ) : pageItems.map((h, idx) => {
            const estado = getEstadoTurno(h);
            const mat = getMat(h);
            return (
              <View key={h.id} style={[styles.tableRow, idx % 2 === 1 && { backgroundColor: "#181D22" }]}>
                <Text style={[styles.td,{width:110,flexGrow:1,flexBasis:110}]}>{getUnidad(h)}</Text>
                <Text style={[styles.td,{width:140,flexGrow:1,flexBasis:140}]}>{mat}</Text>
                <Text style={[styles.td,{width:190,flexGrow:1,flexBasis:190}]}>{h.chofer || "N/A"}</Text>
                <Text style={[styles.td,{width:170,flexGrow:1,flexBasis:170}]}>{getRuta(h)}</Text>
                <Text style={[styles.td,{width:110,flexGrow:1,flexBasis:110}]}>{h.color || "N/A"}</Text>
                <Text style={[styles.td,{width:100,flexGrow:1,flexBasis:100}]}>{h.inicio ? new Date(h.inicio).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : "N/A"}</Text>
                <Text style={[styles.td,{width:100,flexGrow:1,flexBasis:100}]}>{h.fin ? new Date(h.fin).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : "En curso"}</Text>
                <Text style={[styles.td,{width:100,flexGrow:1,flexBasis:100}]}>{formatDur(h)}</Text>
                <View style={[styles.td,{width:140,flexGrow:1,flexBasis:140, flexDirection:"row"}]}>{estadoPill(estado)}</View>
                <View style={[styles.td,{width:90,flexGrow:1,flexBasis:90}]}>
                  <TouchableOpacity style={styles.iconBtn} onPress={() => setTurnoDetalle(h)}><Eye size={16} color="#D6AD36" /></TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
        </ScrollView>

        <View style={styles.paginationRow}>
          <TouchableOpacity style={[styles.pageBtn, paginaSegura<=1 && { opacity: 0.4 }]} disabled={paginaSegura<=1} onPress={()=>setTurnosPagina(p=>Math.max(1,p-1))}><Text style={styles.pageBtnText}>Anterior</Text></TouchableOpacity>
          <Text style={styles.cardInfo}>Página {paginaSegura} de {totalPages} · {filtrados.length} registros</Text>
          <TouchableOpacity style={[styles.pageBtn, paginaSegura>=totalPages && { opacity: 0.4 }]} disabled={paginaSegura>=totalPages} onPress={()=>setTurnosPagina(p=>Math.min(totalPages,p+1))}><Text style={styles.pageBtnText}>Siguiente</Text></TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderInformes = () => {
    const enRango = (ts) => {
      if (!ts) return false;
      const d = new Date(ts);
      const ymd = d.toISOString().slice(0,10);
      if (infDesde && ymd < infDesde) return false;
      if (infHasta && ymd > infHasta) return false;
      return true;
    };
    const base = historial.filter((h) => {
      const mat = h.matricula || unidadesGestion.find(u=>u.id===h.unidad||u.numeroUnidad===h.unidad)?.matricula || "";
      const unidadNom = h.unidadNombre || h.unidad || "";
      const rutaNom = h.rutaNombre || h.ruta || "";
      if (infDesde || infHasta) { if (!h.inicio || !enRango(h.inicio)) return false; }
      if (infConductor !== "Todos" && h.chofer !== infConductor) return false;
      if (infUnidad !== "Todos" && unidadNom !== infUnidad) return false;
      if (infColor !== "Todos" && h.color !== infColor) return false;
      if (infRuta !== "Todas" && rutaNom !== infRuta) return false;
      return true;
    });

    const turnosCompletos = base.filter((h)=>h.inicio && h.fin);
    const duracionMs = turnosCompletos.reduce((acc,h)=>acc + Math.max(0,(h.fin-h.inicio)),0);
    const duracionHrs = (duracionMs/3600000);
    const unidadesUsadas = new Set(base.map(h=>h.unidadNombre||h.unidad).filter(Boolean)).size;
    const conductoresTrab = new Set(base.map(h=>h.chofer).filter(Boolean)).size;

    // Agrupaciones
    const porDia = {};
    const porSemana = {};
    const porMes = {};
    const porUnidad = {};
    const porConductor = {};
    const porRuta = {};
    base.forEach((h) => {
      if (!h.inicio) return;
      const d = new Date(h.inicio);
      const dia = d.toISOString().slice(0,10);
      const mes = dia.slice(0,7);
      const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      const dayNum = tmp.getUTCDay() || 7;
      tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(),0,1));
      const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1)/7);
      const semana = `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2,"0")}`;
      porDia[dia]=(porDia[dia]||0)+1;
      porSemana[semana]=(porSemana[semana]||0)+1;
      porMes[mes]=(porMes[mes]||0)+1;
      const u=h.unidadNombre||h.unidad||"N/A"; porUnidad[u]=(porUnidad[u]||0)+1;
      const c=h.chofer||"N/A"; porConductor[c]=(porConductor[c]||0)+1;
      const r=h.rutaNombre||h.ruta||"N/A"; porRuta[r]=(porRuta[r]||0)+1;
    });
    const topEntries = (obj, n=5) => Object.entries(obj).sort((a,b)=>b[1]-a[1]).slice(0,n);

    const conductoresOpts = ["Todos", ...Array.from(new Set(historial.map(h=>h.chofer).filter(Boolean)))];
    const unidadesOpts = ["Todos", ...Array.from(new Set(historial.map(h=>h.unidadNombre||h.unidad).filter(Boolean)))];
    const coloresOpts = ["Todos", ...Array.from(new Set(historial.map(h=>h.color).filter(Boolean)))];
    const rutasOpts = ["Todas", ...Array.from(new Set(historial.map(h=>h.rutaNombre||h.ruta).filter(Boolean)))];

    const exportCsv = () => {
      const header = ["Fecha","Conductor","Unidad","Matricula","Ruta","Inicio","Fin","Duracion"];
      const rows = base.map((h) => {
        const mat = h.matricula || unidadesGestion.find(u=>u.id===h.unidad||u.numeroUnidad===h.unidad)?.matricula || "";
        const dur = (h.inicio && h.fin) ? ((h.fin-h.inicio)/60000).toFixed(0)+" min" : "";
        return [h.inicio?new Date(h.inicio).toLocaleDateString():"", h.chofer||"", h.unidadNombre||h.unidad||"", mat, h.rutaNombre||h.ruta||"", h.inicio?new Date(h.inicio).toLocaleTimeString():"", h.fin?new Date(h.fin).toLocaleTimeString():"", dur];
      });
      const csv = [header, ...rows].map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
      if (Platform.OS === "web" && typeof Blob !== "undefined") {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = "informe_biotransit.csv"; a.click();
        URL.revokeObjectURL(url);
      } else {
        Alert.alert("Exportar", "Exportación CSV disponible en versión web. En móvil, copia los datos desde el historial.");
      }
    };

    const SelectChips = ({ label, value, options, onChange }) => (
      <View style={{ marginBottom: 8 }}>
        <Text style={styles.label}>{label}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={styles.filterRow}>{options.map((o)=>(<TouchableOpacity key={String(o)} style={[styles.chip, value===o && styles.chipActive]} onPress={()=>onChange(o)}><Text style={[styles.chipText, value===o && styles.chipTextActive]}>{String(o)}</Text></TouchableOpacity>))}</View></ScrollView>
      </View>
    );

    return (
      <View>
        <Text style={styles.sectionTitle}>Reportes</Text>
        <Text style={styles.sectionSubtitle}>Estadísticas e historial de operaciones (datos reales).</Text>

        <Text style={styles.label}>Fecha inicial (YYYY-MM-DD)</Text>
        <TextInput style={styles.input} value={infDesde} onChangeText={setInfDesde} placeholder="2026-12-01" placeholderTextColor="#6B7280" />
        <Text style={styles.label}>Fecha final (YYYY-MM-DD)</Text>
        <TextInput style={styles.input} value={infHasta} onChangeText={setInfHasta} placeholder="2026-12-31" placeholderTextColor="#6B7280" />
        <SelectChips label="Conductor" value={infConductor} options={conductoresOpts} onChange={setInfConductor} />
        <SelectChips label="Unidad" value={infUnidad} options={unidadesOpts} onChange={setInfUnidad} />
        <SelectChips label="Color" value={infColor} options={coloresOpts} onChange={setInfColor} />
        <SelectChips label="Ruta" value={infRuta} options={rutasOpts} onChange={setInfRuta} />

        <View style={styles.statsRow}>
          <StatCard icon={History} value={base.length} label="Turnos realizados" />
          <StatCard icon={BusFront} value={unidadesUsadas} label="Unidades utilizadas" />
          <StatCard icon={Users} value={conductoresTrab} label="Conductores trabajaron" />
          <StatCard icon={Check} value={turnosCompletos.length ? `${duracionHrs.toFixed(1)} h` : "N/D"} label="Tiempo total operación" color="#22C55E" />
        </View>
        <View style={styles.card}><Text style={styles.cardInfo}>Kilómetros recorridos: { "No hay información disponible" }</Text></View>

        <Text style={styles.sectionTitle}>Estadísticas</Text>
        <View style={styles.card}><Text style={styles.cardTitle}>Actividad diaria</Text>{topEntries(porDia).length?topEntries(porDia,7).map(([k,v])=><Text key={k} style={styles.cardInfo}>{k}: {v}</Text>):<Text style={styles.cardInfo}>No hay información disponible</Text>}</View>
        <View style={styles.card}><Text style={styles.cardTitle}>Actividad semanal</Text>{topEntries(porSemana).length?topEntries(porSemana,7).map(([k,v])=><Text key={k} style={styles.cardInfo}>{k}: {v}</Text>):<Text style={styles.cardInfo}>No hay información disponible</Text>}</View>
        <View style={styles.card}><Text style={styles.cardTitle}>Actividad mensual</Text>{topEntries(porMes).length?topEntries(porMes,7).map(([k,v])=><Text key={k} style={styles.cardInfo}>{k}: {v}</Text>):<Text style={styles.cardInfo}>No hay información disponible</Text>}</View>
        <View style={styles.card}><Text style={styles.cardTitle}>Unidades con mayor actividad</Text>{topEntries(porUnidad).length?topEntries(porUnidad).map(([k,v])=><Text key={k} style={styles.cardInfo}>{k}: {v} turnos</Text>):<Text style={styles.cardInfo}>No hay información disponible</Text>}</View>
        <View style={styles.card}><Text style={styles.cardTitle}>Conductores con mayor actividad</Text>{topEntries(porConductor).length?topEntries(porConductor).map(([k,v])=><Text key={k} style={styles.cardInfo}>{k}: {v} turnos</Text>):<Text style={styles.cardInfo}>No hay información disponible</Text>}</View>
        <View style={styles.card}><Text style={styles.cardTitle}>Turnos por ruta</Text>{topEntries(porRuta).length?topEntries(porRuta).map(([k,v])=><Text key={k} style={styles.cardInfo}>{k}: {v}</Text>):<Text style={styles.cardInfo}>No hay información disponible</Text>}</View>

        <View style={styles.rowBetween}><Text style={styles.sectionTitle}>Historial</Text><TouchableOpacity style={styles.smallBtn} onPress={exportCsv}><Text style={styles.smallBtnText}>Exportar CSV</Text></TouchableOpacity></View>
        {base.length === 0 ? <Text style={styles.emptyText}>No hay información disponible.</Text> : base.slice(0,50).map((h) => {
          const mat = h.matricula || unidadesGestion.find(u=>u.id===h.unidad||u.numeroUnidad===h.unidad)?.matricula || "Pendiente de matrícula";
          const dur = (h.inicio && h.fin) ? Math.round((h.fin-h.inicio)/60000) + " min" : "N/D";
          return (
            <View key={h.id} style={styles.card}>
              <Text style={styles.cardTitle}>{h.inicio ? new Date(h.inicio).toLocaleDateString() : "N/A"} - {h.chofer || "N/A"}</Text>
              <Text style={styles.cardInfo}>Unidad: {h.unidadNombre||h.unidad||"N/A"} · Matrícula: {mat}</Text>
              <Text style={styles.cardInfo}>Ruta: {h.rutaNombre||h.ruta||"N/A"} · Color: {h.color||"N/A"}</Text>
              <Text style={styles.cardInfo}>Inicio: {h.inicio?new Date(h.inicio).toLocaleTimeString():"N/A"} · Fin: {h.fin?new Date(h.fin).toLocaleTimeString():"En curso"}</Text>
              <Text style={styles.cardInfo}>Duración: {dur}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  const renderReportes = () => {
    const ESTADOS_REPORTE = ["En lista", "En proceso", "Arreglado"];
    const tipos = ["Todos", ...Array.from(new Set(reportesChoferes.map((r) => r.tipo || r.categoria).filter(Boolean)))];
    const estados = ["Todos", ...Array.from(new Set([...ESTADOS_REPORTE, ...reportesChoferes.map((r) => statusLabel(r.estado, r.resuelta))].filter(Boolean)))];
    const q = busquedaReporte.trim().toLowerCase();

    const cambiarEstadoReporte = async (r, nuevoEstado) => {
      if (!db || !r?.id) return;
      setActualizandoEstadoReporte(r.id);
      try {
        await updateDoc(doc(db, COLECCION_REPORTES_CHOFERES, r.id), {
          estado: nuevoEstado,
          resuelta: nuevoEstado === "Arreglado",
        });
      } catch (e) {
        Alert.alert("No se pudo cambiar el estado", e?.message || "Permisos insuficientes para actualizar este reporte.");
      } finally {
        setActualizandoEstadoReporte(null);
        setEstadoMenuReporte(null);
      }
    };

    const esReporteChoferOCamion = (r) => {
      const tipo = String(r.tipo || r.categoria || "").toLowerCase().trim();
      const origen = String(r.origen || r.appOrigen || r.fuente || "").toLowerCase();
      const texto = `${tipo} ${origen}`;
      // Excluir errores de la app/sistema
      if (texto.includes("error en la aplic") || texto.includes("bug") || texto.includes("sistema")) return false;
      const tieneChofer = !!(r.chofer || r.folio || r.nombreChofer || r.usuarioReporta?.nombre);
      const tieneCamion = !!(r.unidad || r.unidadRelacionada?.numeroEconomico || r.matricula || r.placa || r.camion);
      const esChofer = texto.includes("chofer") || texto.includes("conductor");
      const esCamion = tieneCamion || texto.includes("camion") || texto.includes("camión") || texto.includes("unidad") || texto.includes("vehic") || texto.includes("falla") || texto.includes("mecan") || texto.includes("limpieza");
      return esChofer || esCamion || (tieneChofer && tieneCamion);
    };

    const filtrados = reportesChoferes.filter((r) => {
      if (!esReporteChoferOCamion(r)) return false;
      const tipo = r.tipo || r.categoria || "Sin tipo";
      const estado = statusLabel(r.estado, r.resuelta);
      if (filtroTipoReporte !== "Todos" && tipo !== filtroTipoReporte) return false;
      if (filtroEstadoReporte !== "Todos" && estado !== filtroEstadoReporte) return false;
      if (!q) return true;
      const texto = [
        r.descripcion, r.queja, r.motivo, r.nombre, r.usuarioReporta?.nombre,
        r.usuarioReporta?.email, r.unidad, r.unidadRelacionada?.numeroEconomico,
        r.unidadRelacionada?.id, r.ruta, r.matricula, r.reporteId, r.id,
      ].filter(Boolean).join(" ").toLowerCase();
      return texto.includes(q);
    });

    const reportesVisibles = reportesChoferes.filter(esReporteChoferOCamion);
    const resueltos = reportesVisibles.filter((r) => isReporteResuelto(r.estado, r.resuelta)).length;
    const sobreConductores = reportesVisibles.filter((r) => String(r.tipo || r.categoria || "").toLowerCase().includes("conductor")).length;

    return (
      <View>
        <Text style={styles.sectionTitle}>Reportes de choferes</Text>

        <View style={styles.statsRow}>
          <StatCard icon={FileText} value={reportesVisibles.length} label="Reportes de choferes" />
          <StatCard icon={CircleCheck} value={resueltos} label="Arreglados" color="#22C55E" />
          <StatCard icon={Users} value={sobreConductores} label="Sobre conductores" />
        </View>

        <View style={styles.searchRow}>
          <Search size={16} color="#9CA3AF" />
          <TextInput
            style={styles.searchInput}
            value={busquedaReporte}
            onChangeText={setBusquedaReporte}
            placeholder="Buscar por descripción, chofer, unidad, ruta o folio"
            placeholderTextColor="#6B7280"
          />
        </View>

        <Text style={styles.label}>Tipo de reporte</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.filterRow}>
            {tipos.map((t) => (
              <TouchableOpacity key={t} style={[styles.chip, filtroTipoReporte === t && styles.chipActive]} onPress={() => setFiltroTipoReporte(t)}>
                <Text style={[styles.chipText, filtroTipoReporte === t && styles.chipTextActive]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        <Text style={styles.label}>Estado</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.filterRow}>
            {estados.map((e) => (
              <TouchableOpacity key={e} style={[styles.chip, filtroEstadoReporte === e && styles.chipActive]} onPress={() => setFiltroEstadoReporte(e)}>
                <Text style={[styles.chipText, filtroEstadoReporte === e && styles.chipTextActive]}>{e}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {filtrados.length === 0 ? (
          <View style={styles.emptyState}>
            <FileText size={48} color="#9CA3AF" />
            <Text style={styles.emptyTitle}>Sin reportes de choferes</Text>
            <Text style={styles.emptyDesc}>No hay reportes que coincidan con los filtros seleccionados.</Text>
          </View>
        ) : filtrados.map((r) => {
          const tipo = r.tipo || r.categoria || "Sin tipo";
          const estado = statusLabel(r.estado, r.resuelta);
          const nombre = r.nombre || r.usuarioReporta?.nombre || r.conductorRelacionado?.nombre || "N/A";
          const unidad = r.unidad || r.unidadRelacionada?.numeroEconomico || r.unidadRelacionada?.id || "-";
          const ruta = r.ruta || "-";
          const fechaMs = fechaReporteMs(r);
          const fechaTxt = fechaMs ? new Date(fechaMs).toLocaleString("es-MX") : (r.fecha || "N/A");
          const esResuelto = isReporteResuelto(r.estado, r.resuelta);
          const colorEstado = statusColor(r.estado, r.resuelta);
          return (
            <View key={r.id} style={[styles.card, { borderLeftColor: colorEstado }]}>
              <View style={styles.cardHeader}>
                <FileText size={20} color={colorEstado} />
                <Text style={styles.cardTitle}>{r.descripcion || r.queja || r.motivo || "Sin descripción"}</Text>
              </View>
              <Text style={styles.cardInfo}>Tipo: {tipo} · Estado: {estado}</Text>
              <Text style={styles.cardInfo}>Reporta: {nombre}{r.usuarioReporta?.email ? ` · ${r.usuarioReporta.email}` : ""}</Text>
              <Text style={styles.cardInfo}>Unidad: {unidad} · Ruta: {ruta}{r.matricula ? ` · Matrícula: ${r.matricula}` : ""}</Text>
              <Text style={styles.cardInfo}>Fecha: {fechaTxt}{r.hora ? ` · Hora: ${r.hora}` : ""}</Text>
              <Text style={styles.cardInfo}>Origen: {r.origenApp || r.appOrigen || "N/A"}{r.reporteId ? ` · Folio: ${r.reporteId}` : ""}</Text>

              <Text style={[styles.label, { marginTop: 10 }]}>Cambiar estado</Text>
              <TouchableOpacity
                disabled={actualizandoEstadoReporte === r.id}
                style={[styles.input, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }, actualizandoEstadoReporte === r.id && { opacity: 0.6 }]}
                onPress={() => setEstadoMenuReporte(estadoMenuReporte === r.id ? null : r.id)}
              >
                <Text style={{ color: statusColor(estado, r.resuelta), fontWeight: "600" }}>
                  {actualizandoEstadoReporte === r.id ? "Guardando..." : statusLabel(estado, r.resuelta)}
                </Text>
                <ChevronDown size={16} color="#9CA3AF" />
              </TouchableOpacity>

              {estadoMenuReporte === r.id ? (
                <View style={[styles.filterRow, { marginTop: 8 }]}>
                  {ESTADOS_REPORTE.map((nuevoEstado) => (
                    <TouchableOpacity
                      key={nuevoEstado}
                      disabled={actualizandoEstadoReporte === r.id}
                      style={[styles.chip, estado === nuevoEstado && styles.chipActive, { marginBottom: 8, paddingVertical: 10 }, actualizandoEstadoReporte === r.id && { opacity: 0.6 }]}
                      onPress={() => cambiarEstadoReporte(r, nuevoEstado)}
                    >
                      <Text style={[styles.chipText, estado === nuevoEstado && styles.chipTextActive, { color: statusColor(nuevoEstado, nuevoEstado === "Arreglado"), fontWeight: "600" }]}>
                        {nuevoEstado}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity style={[styles.actionBtn, { backgroundColor: "#374151", marginTop: 8 }]} onPress={() => setEstadoMenuReporte(null)}>
                    <Text style={styles.actionBtnText}>CANCELAR</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    );
  };

  const renderDocumentos = () => (
    <View>
      <View style={styles.rowBetween}><View style={{flex:1}}><Text style={styles.sectionTitle}>Documentación de vehículos</Text><Text style={styles.sectionSubtitle}>Control de documentos y vencimientos.</Text></View>
        <TouchableOpacity style={styles.smallBtn} onPress={() => { setDocForm({ unidadId:"",tipo:"Tarjeta de circulación",vencimiento:"",archivo:"",notas:"" }); setShowDocForm(true); }}><Plus size={16} color="#0B0D0F" /><Text style={styles.smallBtnText}>Nuevo</Text></TouchableOpacity>
      </View>
      {documentos.length === 0 ? <Text style={styles.emptyText}>No hay documentos registrados.</Text> : documentos.map((d) => (
        <View key={d.id} style={styles.card}>
          <View style={styles.cardHeader}><Shield size={20} color="#D6AD36" /><Text style={styles.cardTitle}>{d.tipo} - {d.unidadId}</Text></View>
          <Text style={styles.cardInfo}>Vencimiento: {d.vencimiento || "N/A"}</Text>
          {d.archivo ? <Text style={styles.cardInfo}>Archivo: {d.archivo}</Text> : null}
          {d.notas ? <Text style={styles.cardInfo}>Notas: {d.notas}</Text> : null}
        </View>
      ))}
      {showDocForm ? (<Modal visible transparent animationType="fade" onRequestClose={() => setShowDocForm(false)}>
        <View style={styles.modalOverlay}><View style={styles.modalCard}>
          <View style={styles.rowBetween}><Text style={styles.modalTitle}>Nuevo documento</Text><TouchableOpacity onPress={() => setShowDocForm(false)}><X size={20} color="#9CA3AF" /></TouchableOpacity></View>
          <Text style={styles.label}>Unidad (ID/número económico)</Text><TextInput style={styles.input} value={docForm.unidadId} onChangeText={(v)=>setDocForm(p=>({...p,unidadId:v}))} placeholder="CAM-001" placeholderTextColor="#6B7280" />
          <Text style={styles.label}>Tipo</Text><View style={styles.filterRow}>{["Tarjeta de circulación","Póliza de seguro","Verificación vehicular"].map((t)=>(<TouchableOpacity key={t} style={[styles.chip, docForm.tipo===t&&styles.chipActive]} onPress={()=>setDocForm(p=>({...p,tipo:t}))}><Text style={[styles.chipText, docForm.tipo===t&&styles.chipTextActive]}>{t}</Text></TouchableOpacity>))}</View>
          <Text style={styles.label}>Vencimiento (YYYY-MM-DD)</Text><TextInput style={styles.input} value={docForm.vencimiento} onChangeText={(v)=>setDocForm(p=>({...p,vencimiento:v}))} placeholder="2026-12-31" placeholderTextColor="#6B7280" />
          <Text style={styles.label}>Archivo/URL (opcional)</Text><TextInput style={styles.input} value={docForm.archivo} onChangeText={(v)=>setDocForm(p=>({...p,archivo:v}))} placeholder="URL" placeholderTextColor="#6B7280" />
          <Text style={styles.label}>Notas</Text><TextInput style={styles.input} value={docForm.notas} onChangeText={(v)=>setDocForm(p=>({...p,notas:v}))} placeholder="Notas" placeholderTextColor="#6B7280" />
          <TouchableOpacity style={styles.actionBtn} onPress={saveDoc} disabled={savingDoc}>{savingDoc?<ActivityIndicator color="#fff"/>:<Text style={styles.actionBtnText}>GUARDAR</Text>}</TouchableOpacity>
        </View></View>
      </Modal>) : null}
    </View>
  );

  const renderConfig = () => (
    <View>
      <Text style={styles.sectionTitle}>Configuración y permisos</Text>
      <Text style={styles.sectionSubtitle}>Administración básica del sistema.</Text>
      <View style={styles.card}>
        <View style={styles.cardHeader}><Shield size={20} color="#D6AD36" /><Text style={styles.cardTitle}>Administrador</Text></View>
        <Text style={styles.cardInfo}>Correo: {user?.email || "N/A"}</Text>
        <Text style={styles.cardInfo}>Rol: Administrador</Text>
        <Text style={styles.cardInfo}>Los cambios administrativos requieren sesión activa de admin.</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.cardHeader}><Settings size={20} color="#D6AD36" /><Text style={styles.cardTitle}>Sistema</Text></View>
        <Text style={styles.cardInfo}>Colección unidades: {col("unidades")}</Text>
        <Text style={styles.cardInfo}>Colección rutas admin: {col("rutas_admin")}</Text>
        <Text style={styles.cardInfo}>Colección historial: {col("historial_turnos")}</Text>
        <Text style={styles.cardInfo}>Colección documentos: {col("documentos_unidades")}</Text>
        <Text style={styles.cardInfo}>Colección reportes de choferes: {COLECCION_REPORTES_CHOFERES}</Text>
      </View>
    </View>
  );

  const renderContenido = () => {
    switch (tabActiva) {
      case "unidades": return renderUnidades();
      case "choferes": return renderChoferes();
      case "rutas": return renderRutas();
      case "gps": return renderGPS();
      case "turnos": return renderTurnos();
      case "reportes": return renderReportes();
      default: return renderInicio();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.layout}>
        {IS_DESKTOP && Sidebar}
        {!IS_DESKTOP && drawerVisible && (
          <View style={styles.drawerOverlay}>
            <TouchableOpacity style={styles.drawerBg} activeOpacity={1} onPress={() => setDrawerVisible(false)} />
            {Sidebar}
          </View>
        )}
        <View style={styles.main}>
          <View style={styles.topBar}>
            {!IS_DESKTOP && <TouchableOpacity onPress={() => setDrawerVisible(true)} style={styles.menuBtn}><Menu size={22} color="#D6AD36" /></TouchableOpacity>}
            <View style={{ flex: 1 }}>
              <Text style={styles.topTitle}>Panel de administración</Text>
              <Text style={styles.topSubtitle}>Bienvenido al centro de control de BioTransit.</Text>
            </View>
            <View style={styles.topRight}>
              {IS_DESKTOP ? <Text style={styles.topDate}>{fechaActual}</Text> : <Text style={styles.topDateShort}>{new Date().toLocaleDateString("es-MX",{day:"2-digit",month:"short"})}</Text>}
              <View style={styles.topAvatar}><Text style={styles.topAvatarText}>{(user?.email||"A").charAt(0).toUpperCase()}</Text></View>
            </View>
          </View>
          <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
            {cargando ? <ActivityIndicator size="large" color="#D6AD36" style={{ marginTop: 40 }} /> : <SectionErrorBoundary>{renderContenido()}</SectionErrorBoundary>}
          </ScrollView>
        </View>
      </View>

      {!!deactivateModal ? (<Modal visible transparent animationType="fade" onRequestClose={() => setDeactivateModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Desactivar conductor</Text>
            <Text style={[styles.cardInfo, { marginBottom: 12 }]}>Selecciona el motivo de desactivación para {deactivateModal?.chofer?.nombre || "el conductor"}.</Text>
            {["Incapacidad","Permiso temporal","Suspensión administrativa","Documentación pendiente","Baja del servicio","Otro"].map((m) => (
              <TouchableOpacity key={m} style={[styles.chip, { marginBottom: 8 }, motivoInactividad===m && styles.chipActive]} onPress={() => setMotivoInactividad(m)}>
                <Text style={[styles.chipText, motivoInactividad===m && styles.chipTextActive]}>{m}</Text>
              </TouchableOpacity>
            ))}
            {motivoInactividad === "Otro" && (
              <TextInput style={styles.input} value={motivoOtro} onChangeText={setMotivoOtro} placeholder="Escribe el motivo" placeholderTextColor="#6B7280" />
            )}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: "#EF4444" }]} onPress={async () => {
  const c = deactivateModal?.chofer;
  if (!c) return;

  // El documento original se identifica por el UID de Firebase.
  const docId = String(c.uid || c.id || "").trim();

  if (!docId) {
    Alert.alert("Error", "No se encontró el ID real del conductor.");
    return;
  }

  const motivo = motivoInactividad === "Otro"
    ? motivoOtro.trim()
    : motivoInactividad;

  if (!motivo) {
    Alert.alert("Atención", "Selecciona un motivo.");
    return;
  }

  try {
    const fecha = Date.now();
    const prevHist = Array.isArray(c.historialInactividad)
      ? c.historialInactividad
      : [];

    const payload = {
      activo: false,
      motivoInactividad: motivo,
      fechaInactividad: fecha,
      adminInactividad: user?.email || "admin",
      historialInactividad: [
        ...prevHist,
        {
          tipo: "desactivacion",
          motivo,
          fecha,
          admin: user?.email || "admin",
        }
      ],
      actualizadoEn: fecha,
    };

    // IMPORTANTE: updateDoc NO crea documentos nuevos.
    try {
      await updateDoc(doc(db, "usuarios_choferes", docId), payload);
    } catch (e1) {
      // Si el registro viene de legacy y no existe en usuarios_choferes, actualiza legacy.
      if (String(e1?.code || '').includes('not-found') || String(e1?.message || '').toLowerCase().includes('no document')) {
        await updateDoc(doc(db, "usuarios", docId), payload);
      } else {
        throw e1;
      }
    }

    localChoferUpdatesRef.current[docId] = {
      activo: false,
      motivoInactividad: motivo,
      ts: fecha
    };

    const aplicar = (x) => ((String(x?.uid || x?.id || '').trim() === docId) ? { ...x, activo: false, motivoInactividad: motivo } : x);
    setChoferes(prev => prev.map(aplicar));
    setChoferesLegacy(prev => prev.map(aplicar));

    setDeactivateModal(null);

    Alert.alert(
      "Listo",
      "El conductor fue desactivado correctamente."
    );

  } catch (e) {
    console.error("Error al desactivar conductor:", e);

    Alert.alert(
      "Error",
      e?.message || "No se pudo desactivar el conductor."
    );
  }
}}>
                <Text style={styles.actionBtnText}>DESACTIVAR</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: "#374151" }]} onPress={() => setDeactivateModal(null)}>
                <Text style={styles.actionBtnText}>CANCELAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>) : null}

      {!!turnoDetalle ? (<Modal visible transparent animationType="fade" onRequestClose={() => setTurnoDetalle(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}><Text style={styles.modalTitle}>Detalle del turno</Text><TouchableOpacity onPress={()=>setTurnoDetalle(null)}><X size={20} color="#9CA3AF" /></TouchableOpacity></View>
            {turnoDetalle && (() => {
              const h = turnoDetalle;
              const mat = h.matricula || unidadesGestion.find(u=>u.id===h.unidad||u.numeroUnidad===h.unidad||u.numeroEconomico===h.unidad)?.matricula || "Pendiente de matrícula";
              const estado = (h.estado === "finalizado" || h.fin) ? "Finalizado" : (h.estado === "en_curso" && !h.fin ? "Activo" : "Pendiente de cierre");
              const dur = (h.inicio && h.fin) ? Math.round((h.fin-h.inicio)/60000)+" min" : "N/D";
              return <View style={{ gap: 6 }}>
                <Text style={styles.cardInfo}>Unidad: <Text style={{color:'#F5F5F5'}}>{h.unidadNombre||h.unidad||"N/A"}</Text></Text>
                <Text style={styles.cardInfo}>Matrícula: <Text style={{color:'#F5F5F5'}}>{mat}</Text></Text>
                <Text style={styles.cardInfo}>Conductor: <Text style={{color:'#F5F5F5'}}>{h.chofer||"N/A"}</Text></Text>
                <Text style={styles.cardInfo}>Folio: <Text style={{color:'#F5F5F5'}}>{h.folio||"N/A"}</Text></Text>
                <Text style={styles.cardInfo}>Ruta: <Text style={{color:'#F5F5F5'}}>{h.rutaNombre||h.ruta||"N/A"}</Text></Text>
                <Text style={styles.cardInfo}>Color: <Text style={{color:'#F5F5F5'}}>{h.color||"N/A"}</Text></Text>
                <Text style={styles.cardInfo}>Inicio: <Text style={{color:'#F5F5F5'}}>{h.inicio?new Date(h.inicio).toLocaleString():"N/A"}</Text></Text>
                <Text style={styles.cardInfo}>Fin: <Text style={{color:'#F5F5F5'}}>{h.fin?new Date(h.fin).toLocaleString():"En curso"}</Text></Text>
                <Text style={styles.cardInfo}>Duración: <Text style={{color:'#F5F5F5'}}>{dur}</Text></Text>
                <Text style={styles.cardInfo}>Estado: <Text style={{color:'#F5F5F5'}}>{estado}</Text></Text>
              </View>;
            })()}
          </View>
        </View>
      </Modal>) : null}

      {!!nipModal ? (<Modal visible transparent animationType="fade" onRequestClose={() => setNipModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>¡Unidad registrada correctamente!</Text>
            <View style={{ marginTop: 12, gap: 8 }}>
              <Text style={styles.cardInfo}>Unidad: <Text style={{ color:'#F5F5F5', fontWeight:'bold' }}>{nipModal?.numeroUnidad || nipModal?.numeroEconomico}</Text></Text>
              <Text style={styles.cardInfo}>Matrícula: <Text style={{ color:'#F5F5F5', fontWeight:'bold' }}>{nipModal?.matricula}</Text></Text>
              <Text style={styles.cardInfo}>NIP: <Text style={{ color:'#D6AD36', fontWeight:'bold', fontSize:18 }}>{nipModal?.nip}</Text></Text>
              <Text style={[styles.cardInfo, { color:'#F59E0B' }]}>Guarda este NIP. No debe mostrarse públicamente de nuevo.</Text>
            </View>
            <View style={{ flexDirection:'row', gap:10, marginTop:16 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex:1, backgroundColor:'#D6AD36' }]} onPress={() => { if (nipModal?.nip) { copiarTexto(nipModal.nip).then(()=>Alert.alert('Copiado', 'NIP copiado al portapapeles.')); } }}>
                <Text style={[styles.actionBtnText, { color:'#0B0D0F' }]}>COPIAR NIP</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex:1 }]} onPress={() => setNipModal(null)}>
                <Text style={styles.actionBtnText}>CERRAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>) : null}

      {!!nipView ? (<Modal visible transparent animationType="fade" onRequestClose={() => setNipView(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>NIP de la unidad</Text>
            <View style={{ marginTop: 12, gap: 8 }}>
              <Text style={styles.cardInfo}>Unidad: <Text style={{ color:'#F5F5F5', fontWeight:'bold' }}>{nipView?.numeroUnidad || nipView?.numeroEconomico || nipView?.id}</Text></Text>
              <Text style={styles.cardInfo}>Matrícula: <Text style={{ color:'#F5F5F5', fontWeight:'bold' }}>{nipView?.matricula || "Pendiente de matrícula"}</Text></Text>
              <Text style={styles.cardInfo}>NIP: <Text style={{ color:'#D6AD36', fontWeight:'bold', fontSize:18 }}>{nipView?.nip || (NIPS_UNIDADES_INVERT[nipView?.id] || "No disponible")}</Text></Text>
            </View>
            <View style={{ flexDirection:'row', gap:10, marginTop:16 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex:1, backgroundColor:'#D6AD36' }]} onPress={() => { const n = nipView?.nip || NIPS_UNIDADES_INVERT[nipView?.id]; if (n) { copiarTexto(n).then(()=>Alert.alert('Copiado', 'NIP copiado al portapapeles.')); } }}>
                <Text style={[styles.actionBtnText, { color:'#0B0D0F' }]}>COPIAR</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex:1 }]} onPress={() => setNipView(null)}>
                <Text style={styles.actionBtnText}>CERRAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B0D0F" },
  layout: { flex: 1, flexDirection: IS_DESKTOP ? "row" : "column" },
  sidebar: { width: IS_DESKTOP ? 240 : 260, backgroundColor: "#111417", borderRightWidth: 1, borderRightColor: "#292F35", paddingVertical: 20, paddingHorizontal: 16, justifyContent: "space-between" },
  sidebarHeader: { flexDirection: "row", alignItems: "center", marginBottom: 20 },
  sidebarTitle: { color: "#F5F5F5", fontSize: 16, fontWeight: "bold", fontFamily: "Poppins_700Bold" },
  sidebarSubtitle: { color: "#9CA3AF", fontSize: 11, marginTop: 2 },
  sidebarNav: { flex: 1 },
  navItem: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, marginBottom: 2, position: "relative" },
  navItemActivo: { backgroundColor: "rgba(214,173,54,0.12)" },
  navIndicator: { position: "absolute", left: 0, top: 8, bottom: 8, width: 3, backgroundColor: "#D6AD36", borderRadius: 2 },
  navText: { color: "#9CA3AF", fontSize: 13, fontWeight: "500" },
  navTextActivo: { color: "#D6AD36", fontWeight: "600" },
  sidebarFooter: { borderTopWidth: 1, borderTopColor: "#292F35", paddingTop: 14, gap: 10 },
  adminInfo: { flexDirection: "row", alignItems: "center", gap: 10 },
  adminAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#D6AD36", alignItems: "center", justifyContent: "center" },
  adminAvatarText: { color: "#0B0D0F", fontWeight: "bold", fontSize: 13 },
  adminName: { color: "#F5F5F5", fontSize: 13, fontWeight: "600" },
  adminEmail: { color: "#9CA3AF", fontSize: 11 },
  logoutBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "#EF4444" },
  logoutText: { color: "#EF4444", fontSize: 13, fontWeight: "600" },
  drawerOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 999, flexDirection: "row" },
  drawerBg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)" },
  main: { flex: 1, backgroundColor: "#0B0D0F" },
  topBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingTop: 50, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#292F35", backgroundColor: "#0B0D0F" },
  menuBtn: { padding: 6 },
  topTitle: { color: "#F5F5F5", fontSize: 18, fontWeight: "bold", fontFamily: "Poppins_700Bold" },
  topSubtitle: { color: "#9CA3AF", fontSize: 12, marginTop: 2 },
  topRight: { alignItems: "flex-end", gap: 6 },
  topDate: { color: "#9CA3AF", fontSize: 11 },
  topDateShort: { color: "#9CA3AF", fontSize: 10 },
  topAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#D6AD36", alignItems: "center", justifyContent: "center" },
  topAvatarText: { color: "#0B0D0F", fontWeight: "bold", fontSize: 13 },
  content: { flex: 1 },
  contentContainer: { padding: 20, paddingBottom: 40 },
  sectionTitle: { color: "#D6AD36", fontSize: 18, fontWeight: "bold", fontFamily: "Poppins_600SemiBold", marginBottom: 6, borderLeftWidth: 3, borderLeftColor: "#D6AD36", paddingLeft: 10 },
  sectionSubtitle: { color: "#9CA3AF", fontSize: 13, marginBottom: 16, paddingLeft: 13 },
  statsRow: { flexDirection: "row", gap: 12, marginBottom: 24, flexWrap: "wrap" },
  statCard: { flex: 1, minWidth: 140, backgroundColor: "#15191D", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#292F35", gap: 6 },
  statIconBox: { width: 38, height: 38, borderRadius: 10, backgroundColor: "rgba(214,173,54,0.12)", alignItems: "center", justifyContent: "center" },
  statValue: { color: "#F5F5F5", fontSize: 24, fontWeight: "bold", fontFamily: "Poppins_700Bold" },
  statLabel: { color: "#9CA3AF", fontSize: 11 },
  card: { backgroundColor: "#15191D", borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: "#292F35", borderLeftWidth: 3, borderLeftColor: "#D6AD36" },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  cardTitle: { color: "#F5F5F5", fontSize: 14, fontWeight: "600", flex: 1 },
  cardInfo: { color: "#9CA3AF", fontSize: 12, marginTop: 2 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 8 },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  iconBtn: { width: 34, height: 34, borderRadius: 8, backgroundColor: "#1A1F24", borderWidth: 1, borderColor: "#292F35", alignItems: "center", justifyContent: "center" },
  smallBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#D6AD36", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  smallBtnText: { color: "#0B0D0F", fontSize: 12, fontWeight: "bold" },
  activeIndicator: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 14 },
  activeText: { color: "#22C55E", fontSize: 13, fontWeight: "600" },
  emptyState: { alignItems: "center", paddingVertical: 40, paddingHorizontal: 20, backgroundColor: "#15191D", borderRadius: 14, borderWidth: 1, borderColor: "#292F35", borderStyle: "dashed", gap: 10 },
  emptyTitle: { color: "#F5F5F5", fontSize: 16, fontWeight: "600" },
  emptyDesc: { color: "#9CA3AF", fontSize: 13, textAlign: "center" },
  emptyText: { color: "#9CA3AF", fontSize: 13, fontStyle: "italic", paddingVertical: 12 },
  label: { color: "#9CA3AF", fontSize: 11, marginBottom: 4, marginTop: 4 },
  input: { width: "100%", backgroundColor: "#1A1F24", borderWidth: 1, borderColor: "#292F35", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#F5F5F5", fontSize: 13, marginBottom: 10 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#1A1F24", borderWidth: 1, borderColor: "#292F35", borderRadius: 10, paddingHorizontal: 12, marginBottom: 12 },
  searchInput: { flex: 1, color: "#F5F5F5", fontSize: 13, paddingVertical: 10 },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: "#1A1F24", borderWidth: 1, borderColor: "#292F35" },
  chipActive: { backgroundColor: "rgba(214,173,54,0.15)", borderColor: "#D6AD36" },
  chipText: { color: "#9CA3AF", fontSize: 11 },
  chipTextActive: { color: "#D6AD36", fontWeight: "600" },
  actionBtn: { width: "100%", backgroundColor: "#22C55E", paddingVertical: 13, borderRadius: 10, alignItems: "center", marginTop: 8 },
  actionBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "bold", letterSpacing: 1 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", alignItems: "center", padding: 20 },
  modalCard: { width: "100%", maxWidth: 520, backgroundColor: "#15191D", borderRadius: 16, borderWidth: 1, borderColor: "#292F35", padding: 16 },
  modalTitle: { color: "#F5F5F5", fontSize: 16, fontWeight: "bold", fontFamily: "Poppins_600SemiBold" },
  gpsFiltersRow: { flexDirection: "row", gap: 12, flexWrap: "wrap", marginBottom: 12, zIndex: 50 },
  selectBox: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#15191D", borderWidth: 1, borderColor: "#3A4149", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 44 },
  selectBoxText: { color: "#F5F5F5", fontSize: 14, fontWeight: "500", flex: 1 },
  selectOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center", padding: 20 },
  selectOverlayFixed: { position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center", padding: 20, zIndex: 9999 },
  selectModalCard: { width: "100%", maxWidth: 420, backgroundColor: "#15191D", borderWidth: 1, borderColor: "#D6AD36", borderRadius: 14, overflow: "hidden", paddingBottom: 6 },
  selectModalTitle: { color: "#D6AD36", fontSize: 14, fontWeight: "700", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#292F35" },
  selectOption: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#23292F" },
  selectOptionActive: { backgroundColor: "rgba(214,173,54,0.12)" },
  selectOptionText: { color: "#E5E7EB", fontSize: 14 },
  selectOptionTextActive: { color: "#D6AD36", fontWeight: "600" },
  gpsIndicators: { flexDirection: "row", gap: 16, flexWrap: "wrap", marginBottom: 10 },
  gpsIndicator: { flexDirection: "row", alignItems: "center", gap: 6 },
  gpsDot: { width: 8, height: 8, borderRadius: 4 },
  gpsIndicatorText: { color: "#9CA3AF", fontSize: 12 },
  mapContainer: { width: "100%", minHeight: 420, height: 480, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: "#292F35", backgroundColor: "#111417", zIndex: 0 },
  mapFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  selectedUnitCard: { marginTop: 10, backgroundColor: "#15191D", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#D6AD36" },
  selectedGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  unitChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: "#1A1F24", borderWidth: 1, borderColor: "#292F35" },
  unitChipActive: { borderColor: "#D6AD36", backgroundColor: "rgba(214,173,54,0.12)" },
  unitChipText: { color: "#9CA3AF", fontSize: 11 },
  turnosToolbar: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "stretch", marginBottom: 12 },
  dateInput: { minWidth: 110, marginBottom: 0 },
  filterToggleBtn: { flexDirection: "row", alignItems: "center", justifyContent:"center", gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: "#D6AD36", backgroundColor: "rgba(214,173,54,0.08)", minHeight: 42 },
  filterToggleText: { color: "#D6AD36", fontSize: 12, fontWeight: "600" },
  advancedFilters: { backgroundColor: "#15191D", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#292F35", marginBottom: 12 },
  tableWrap: { borderWidth: 1, borderColor: "#292F35", borderRadius: 12, overflow: "hidden", backgroundColor: "#15191D", width: "100%" },
  tableHeader: { flexDirection: "row", backgroundColor: "#1A1F24", borderBottomWidth: 1, borderBottomColor: "#D6AD36", paddingVertical: 14, paddingHorizontal: 12 },
  th: { flex: 1, color: "#D6AD36", fontSize: 13, fontWeight: "700", paddingHorizontal: 8 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#292F35", paddingVertical: 14, paddingHorizontal: 12, alignItems: "center", minHeight: 56 },
  td: { flex: 1, color: "#E5E7EB", fontSize: 13, paddingHorizontal: 8 },
  estadoPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  estadoPillText: { fontSize: 10, fontWeight: "700" },
  paginationRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 12, flexWrap: "wrap" },
  pageBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: "#292F35", backgroundColor: "#1A1F24" },
  pageBtnText: { color: "#F5F5F5", fontSize: 12 },
});
