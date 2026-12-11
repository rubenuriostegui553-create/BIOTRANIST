// Pantalla/flujo principal del chofer (UI + lógica de turno/GPS/reporte).
// Se separó de App.js para que el diseño/flujo del chofer esté en su propio archivo.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  StatusBar, ScrollView, Modal, TextInput, Image,
  KeyboardAvoidingView, Platform, RefreshControl, ActivityIndicator, Alert, BackHandler
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import {
  Bus, Route as RouteIcon, TriangleAlert as AlertTriangle, History,
  User, LogOut, Menu, X, ChevronRight, FileText,
  CheckCircle2, MapPin, Clock, ChevronDown, Check, CircleAlert, Delete
} from 'lucide-react-native';

import { signOut } from 'firebase/auth';
import { collection, doc, addDoc, getDoc, getDocs, setDoc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import QRCodeStyled from 'react-native-qrcode-styled';

import Logo from '../components/Logo';
import QRChoferScreen from './QRChoferScreen';
import RouteSelectField from '../components/RouteSelectField';
import {
  COLECCIONES,
  NIPS_UNIDADES,
  UNIDADES,
  nombreDeRuta,
  nombreDeUnidad,
  getRutas,
  setRutas,
  col,
  ADMIN_EMAIL,
} from '../config/Config';
import { auth, db } from '../config/Firebase';
import { iniciarGPS } from '../services/Gps';
import { useTokenDiario } from '../utils/Token';
import { cargarRutas, cargarColores, suscribirRutas } from '../services/RutasService';
import { enviarReporte } from '../services/ReportService';
import { styles } from '../styles/appStyles';

const NipCircle = ({ isFilled }) => (
  <View
    style={{
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: isFilled ? '#070707' : '#9CA3AF',
      backgroundColor: isFilled ? '#f1f1eb' : 'transparent',
    }}
  />
);

// --- SELECTOR (UNIDAD / RUTA) ---
function SelectField({ label, valueId, options, onChange, icon: Icon }) {
  const [abierto, setAbierto] = useState(false);
  const actual = options.find((opcion) => opcion.id === valueId);

  return (
    <View style={styles.field}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 }}>
        {Icon && <Icon size={12} color="#D6AD36" />}
        <Text style={[styles.label, { marginBottom: 0 }]}>{label}</Text>
      </View>

      <TouchableOpacity
        style={styles.selectMock}
        onPress={() => setAbierto(true)}
        activeOpacity={0.8}
      >
        <Text style={styles.selectText} numberOfLines={1}>
          {actual?.nombre ?? 'Seleccionar'}
        </Text>
        <Text style={styles.selectIcon}>▾</Text>
      </TouchableOpacity>

      <Modal
        visible={abierto}
        transparent
        animationType="fade"
        onRequestClose={() => setAbierto(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setAbierto(false)}
          />

          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{label}</Text>

            <ScrollView
              style={styles.modalList}
              showsVerticalScrollIndicator={false}
            >
              {options.map((opcion) => {
                const seleccionada = opcion.id === valueId;

                return (
                  <TouchableOpacity
                    key={opcion.id}
                    style={[
                      styles.modalOption,
                      seleccionada && styles.modalOptionActive,
                    ]}
                    onPress={() => {
                      onChange(opcion.id);
                      setAbierto(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        seleccionada && styles.modalOptionTextActive,
                      ]}
                    >
                      {opcion.nombre}
                    </Text>
                    {seleccionada && (
                      <Check size={16} color="#00C853" />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setAbierto(false)}
            >
              <Text style={styles.modalCloseText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// --- PANTALLA 1: INICIO DE TURNO ---
function InicioTurnoScreen({ onSuccess, rutasDisponibles = [], coloresDisponibles = [], chofer = '', folio = '' }) {
  const [nip, setNip] = useState('');
  const [unidad, setUnidad] = useState('unidad_05');
  const [ruta, setRuta] = useState(rutasDisponibles[0]?.id || '');
  const maxNipLength = 4;
  const [rutasLista, setRutasLista] = useState(rutasDisponibles.length > 0 ? rutasDisponibles : getRutas());
  const rutas = rutasLista.length > 0 ? rutasLista : getRutas();
  const [unidadesLista, setUnidadesLista] = useState(UNIDADES);

  useEffect(() => {
    let activo = true;
    const cargarUnidades = async () => {
      try {
        if (!db) return;
        const snap = await getDocs(collection(db, "flotilla_global_v2"));
        if (!activo) return;
        const desdeDb = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() || {}) }))
          .filter((u) => {
            const id = String(u.id || '').trim();
            if (!id || id.startsWith('color_')) return false;
            if (u.tipo === 'ruta' || u.tipo === 'color') return false;
            return /^unidad_\d+$/i.test(id) || /^\d{1,3}$/.test(id) || u._fuente === 'admin_unidades';
          })
          .map((u) => {
            const raw = String(u.id || '').trim();
            const id = /^\d{1,3}$/.test(raw) ? `unidad_${raw.padStart(2,'0')}` : raw;
            const n = id.replace(/^unidad_/i, '');
            return { id, nombre: u.unidad || u.nombre || `Unidad ${n}` };
          })
          .sort((a,b)=>String(a.id).localeCompare(String(b.id),'es',{numeric:true}));
        const uniq = Array.from(new Map(desdeDb.map(u => [u.id, u])).values());
        if (uniq.length > 0) {
          setUnidadesLista(uniq);
          setUnidad((prev) => (uniq.some(u => u.id === prev) ? prev : uniq[0].id));
        }
      } catch (e) {
        console.log('No se pudieron cargar unidades', e?.code || e?.message);
      }
    };
    cargarUnidades();
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    let activo = true;
    cargarRutas().then((cargadas) => {
      if (!activo) return;
      if (Array.isArray(cargadas) && cargadas.length > 0) {
        setRutas(cargadas);
        setRutasLista(cargadas);
        if (!cargadas.find((r) => r.id === ruta)) setRuta(cargadas[0].id);
      }
    }).catch(() => {});
    return () => { activo = false; };
  }, []);

  useEffect(() => { if (rutasDisponibles.length > 0) setRutasLista(rutasDisponibles); }, [rutasDisponibles]);
  useEffect(() => { if (rutasLista.length > 0 && !rutasLista.find((r) => r.id === ruta)) setRuta(rutasLista[0].id); }, [rutasLista, ruta]);

  const handleKeyPress = (num) => { if (nip.length < maxNipLength) setNip((prev) => prev + num); };
  const handleBackspace = () => { setNip((prev) => prev.slice(0, -1)); };

  const handleIniciarTurno = async () => {
    if (nip.length !== maxNipLength) { Alert.alert('Atención', 'Por favor ingresa un NIP de 4 dígitos.'); return; }
    if (!ruta) { Alert.alert('Atención', 'Selecciona una ruta antes de iniciar el turno.'); return; }

    let unidadDelNip = NIPS_UNIDADES[nip];
    if (!unidadDelNip && db) {
      try {
        // `unidades_*` puede estar protegida. `flotilla_global_v2` no expone
        // NIPs si las reglas restringen campos; la validación confiable debe
        // ocurrir en Cloud Function `validarNip`.
        const snap = await getDocs(collection(db, "flotilla_global_v2"));
        snap.forEach((d) => {
          const data = d.data() || {};
          if (data.tipo === "ruta" || data.tipo === "color" || String(d.id).startsWith("color_")) return;
          const unitId = d.id || data.id || data.numeroEconomico || data.numeroUnidad || data.unidad || data.placa;
          if (String(data.nip) === String(nip)) unidadDelNip = unitId || unidadDelNip;
        });
      } catch (e) { console.log('Error validando NIP en flotilla', e?.code || e?.message); }
    }

    if (!unidadDelNip) {
      Alert.alert('NIP incorrecto', 'El NIP ingresado no es válido.', [{ text: 'OK', onPress: () => setNip('') }]);
      return;
    }
    if (unidadDelNip !== unidad) {
      Alert.alert('NIP incorrecto', 'El NIP no corresponde a la unidad seleccionada. Verifica tu NIP y la unidad.', [{ text: 'OK', onPress: () => setNip('') }]);
      return;
    }

    let unitData = {};
    let correoTransporte = ADMIN_EMAIL;
    let empresaTransporte = 'Sindicato Alianza';
    let unitMatricula = '';

    try {
      if (db) {
        const rutaSel = rutas.find((r) => r.id === ruta);
        const colorRaw = (rutaSel?.color || 'Azul').trim();
        const colorSel = colorRaw.charAt(0).toUpperCase() + colorRaw.slice(1).toLowerCase();

        try {
          const unitSnap = await getDoc(doc(db, 'flotilla_global_v2', unidad));
          if (unitSnap.exists()) unitData = unitSnap.data() || {};
        } catch (e) {
          console.log('No se pudo leer datos de la unidad en flotilla_global_v2', e);
        }

        correoTransporte = unitData.correoTransporte || ADMIN_EMAIL;
        empresaTransporte = unitData.empresaTransporte || unitData.empresa || unitData.nombreEmpresa || 'Sindicato Alianza';
        unitMatricula = unitData.matricula || '';

        await setDoc(doc(db, 'flotilla_global_v2', unidad), {
          placa: unitData.placa || unidad, unidad: nombreDeUnidad(unidad), chofer: chofer || '', color: colorSel,
          ruta: nombreDeRuta(ruta), rutaActual: nombreDeRuta(ruta), estado: 'En movimiento',
          correoTransporte, empresaTransporte,
          timestamp: Date.now(), ultimaActualizacion: Date.now(),
        }, { merge: true });
      }
    } catch (e) { console.log('No se pudo preparar unidad en Firestore', e); }

    const rutaSel = rutas.find((r) => r.id === ruta);
    let viajeId = null;
    if (db) {
      try {
        const ref = await addDoc(collection(db, col('historial_turnos')), {
          chofer: chofer || '', folio: folio || '', unidad, unidadNombre: nombreDeUnidad(unidad),
          ruta, rutaNombre: nombreDeRuta(ruta), color: rutaSel?.color || 'Azul',
          correoTransporte, empresaTransporte, matricula: unitMatricula,
          inicio: Date.now(), fin: null, estado: 'en_curso', timestamp: Date.now(),
        });
        viajeId = ref.id;
      } catch (e) { console.log('No se pudo registrar historial', e); }
    }
    onSuccess({ unidad, ruta, color: rutaSel?.color || 'Azul', chofer, folio, viajeId, correoTransporte, empresaTransporte, matricula: unitMatricula, placa: unitData.placa || unidad });
  };

  const keypadMatrix = [['1','2','3'],['4','5','6'],['7','8','9'],['','0','delete']];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView style={styles.inicioScroll} contentContainerStyle={styles.inicioScrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={{ alignItems: 'center', marginBottom: 16 }}>
            <Logo width={90} />
            <Text style={styles.logoSubtitle}>SISTEMA DE VALIDACIÓN BIOMÉTRICA</Text>
          </View>

          <View style={styles.selectRow}>
            <SelectField label="Unidad" valueId={unidad} options={unidadesLista} onChange={setUnidad} icon={Bus} />
            <RouteSelectField label="Ruta" valueId={ruta} options={rutas} onChange={setRuta} styles={styles} colores={coloresDisponibles} icon={RouteIcon} />
          </View>

          <View style={styles.nipDisplay}>
            {[...Array(maxNipLength)].map((_, index) => (
              <NipCircle key={index} isFilled={index < nip.length} />
            ))}
          </View>
          <Text style={styles.nipLabel}>Ingresa tu NIP de seguridad</Text>

          <View style={styles.keypad}>
            {keypadMatrix.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.keypadRow}>
                {row.map((item, colIndex) => {
                  if (item === '') return <View key={colIndex} style={styles.keyBtnEmpty} />;
                  if (item === 'delete') return (
                    <TouchableOpacity key={colIndex} style={[styles.keyBtn, styles.deleteBtn]} onPress={handleBackspace}>
                      <Text style={styles.deleteText}>⌫</Text>
                    </TouchableOpacity>
                  );
                  return (
                    <TouchableOpacity key={colIndex} style={styles.keyBtn} onPress={() => handleKeyPress(item)}>
                      <Text style={styles.keyText}>{item}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>

          <TouchableOpacity style={styles.actionBtn} onPress={handleIniciarTurno}>
            <Text style={styles.actionBtnText}>INICIAR TURNO</Text>
          </TouchableOpacity>

          <Text style={styles.helpText}>Al iniciar el turno se compartirá la ubicación de la unidad cada 5 segundos.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
function PantallaPrincipal({ user, onLogout }) {
  const [perfilChofer, setPerfilChofer] = useState(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [perfilVisible, setPerfilVisible] = useState(false);
  const [reporteVisible, setReporteVisible] = useState(false);
  const [reporteCategoria, setReporteCategoria] = useState('bug');
  const [reporteDesc, setReporteDesc] = useState('');
  const [enviandoReporte, setEnviandoReporte] = useState(false);
  const [turno, setTurno] = useState(null);
  const [gps, setGps] = useState({
    modo: 'conectando',
    ultimoEnvio: null,
    error: null,
  });
  const detenerGpsRef = useRef(null);
  const [rutas, setRutasLista] = useState(getRutas());
  const [colores, setColoresLista] = useState([]);

  // Cargar perfil del chofer desde Firestore
  useEffect(() => {
    if (!user?.uid || !db) return;
    const cargarPerfil = async () => {
      try {
        const { doc, getDoc } = await import('firebase/firestore');
        const userDoc = await getDoc(doc(db, 'usuarios', user.uid));
        if (userDoc.exists()) {
          setPerfilChofer(userDoc.data());
        }
      } catch (e) {
        console.log('Error cargando perfil:', e);
      }
    };
    cargarPerfil();
  }, [user?.uid]);

  const refrescarRutas = useCallback(async () => {
    try {
      const cargadas = await cargarRutas();
      setRutasLista(cargadas);
      setRutas(cargadas);
    } catch (e) {
      console.log('Error al refrescar rutas', e);
    }
  }, []);

  const refrescarColores = useCallback(async () => {
    try {
      const cargados = await cargarColores();
      setColoresLista(cargados);
    } catch (e) {
      console.log('Error al refrescar colores', e);
    }
  }, []);

  // Listener en tiempo real para rutas
  useEffect(() => {
    const unsubscribe = suscribirRutas((rutasActualizadas) => {
      setRutasLista(rutasActualizadas);
      setRutas(rutasActualizadas);
    });
    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  useEffect(() => {
    refrescarColores();
  }, [refrescarColores]);

  // Código visual de 4 dígitos (no forma parte del QR oficial).
  const { token: qrToken, renovar: renovarToken, errorToken } = useTokenDiario();

  // Generar un nuevo código cada vez que se inicia un nuevo turno
  useEffect(() => {
    if (turno) {
      renovarToken?.();
    }
  }, [turno, renovarToken]);

  useEffect(() => {
    if (!turno || !qrToken || !db) return undefined;

    const guardarCodigo = async () => {
      try {
        await setDoc(
          doc(db, 'flotilla_global_v2', turno.unidad),
          {
            codigoVerificacion: qrToken,
            ultimaActualizacion: Date.now(),
          },
          { merge: true }
        );
      } catch (e) {
        console.log('No se pudo guardar codigoVerificacion desde App.js', e);
      }
    };

    guardarCodigo();
    const intervalo = setInterval(guardarCodigo, 10000);

    return () => {
      clearInterval(intervalo);
    };
  }, [turno, qrToken]);

  useEffect(() => {
    if (!turno) return undefined;

    let cancelado = false;
    setGps({ modo: 'conectando', ultimoEnvio: null, error: null });

    iniciarGPS(turno, {
      onEnvio: (ms) => {
        if (cancelado) return;
        setGps((prev) => ({
          ...prev,
          ultimoEnvio: ms,
          error: null,
          modo: prev.modo === 'conectando' ? 'activo' : prev.modo,
        }));
      },
      onError: (mensaje) => {
        if (cancelado) return;
        setGps((prev) => ({ ...prev, error: mensaje }));
      },
      onModo: (modo) => {
        if (cancelado) return;
        setGps((prev) => ({ ...prev, modo }));
      },
    })
      .then((detener) => {
        if (cancelado) {
          detener();
          return;
        }
        detenerGpsRef.current = detener;
      })
      .catch((e) => {
        if (cancelado) return;
        setGps((prev) => ({
          ...prev,
          error: e?.message || 'No se pudo iniciar el GPS',
        }));
      });

    return () => {
      cancelado = true;
      detenerGpsRef.current?.();
      detenerGpsRef.current = null;
    };
  }, [turno]);

  const ejecutarFinalizarTurno = useCallback(async () => {
    try {
      if (db && turno?.unidad) {
        await setDoc(
          doc(db, 'flotilla_global_v2', turno.unidad),
          {
            estado: 'Fuera de servicio',
            sinConexion: true,
            ultimaActualizacion: Date.now(),
          },
          { merge: true }
        );
      }
      if (db && turno?.viajeId) {
        await updateDoc(doc(db, col("historial_turnos"), turno.viajeId), {
          fin: Date.now(),
          estado: "finalizado",
        });
      }
    } catch (e) {
      console.log('No se pudo marcar unidad como fuera de servicio', e);
    }
    setTurno(null);
  }, [turno]);

  const finalizarTurno = useCallback(() => {
    // En web, Alert.alert con múltiples botones no siempre dispara el callback,
    // así que usamos confirm() nativo del navegador.
    if (Platform.OS === 'web') {
      const confirmado = typeof window !== 'undefined' && window.confirm
        ? window.confirm('Finalizar turno\n\nSe dejará de compartir la ubicación de la unidad.')
        : true;
      if (confirmado) {
        ejecutarFinalizarTurno();
      }
      return;
    }

    Alert.alert(
      'Finalizar turno',
      'Se dejará de compartir la ubicación de la unidad.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Finalizar',
          style: 'destructive',
          onPress: ejecutarFinalizarTurno,
        },
      ]
    );
  }, [ejecutarFinalizarTurno]);

  // En Android, el botón físico "atrás" no debe cerrar la app dejando el turno
  // activo: pide confirmación y finaliza correctamente.
  useEffect(() => {
    if (!turno || Platform.OS === 'web') return undefined;

    const suscripcion = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        finalizarTurno();
        return true;
      }
    );

    return () => suscripcion.remove();
  }, [turno, finalizarTurno]);

  if (!qrToken) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#111111' }}>
          <Text style={{ color: '#F5F5F5', fontSize: 18, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' }}>No se pudo generar el código de verificación</Text>
          <Text style={{ color: '#9CA3AF', fontSize: 13, textAlign: 'center', marginBottom: 16 }}>{String(errorToken || 'Verifica la instalación de la app e intenta nuevamente.')}</Text>
          <TouchableOpacity style={{ backgroundColor: '#D6AD36', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }} onPress={() => renovarToken?.()}>
            <Text style={{ color: '#0B0D0F', fontWeight: 'bold' }}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (!turno) {
    return (
      <SafeAreaView style={styles.container}>
        {/* Perfil y menú */}
        {user && (
          <View style={styles.perfilBar}>
            <TouchableOpacity
              onPress={() => setMenuVisible(true)}
              activeOpacity={0.7}
              style={styles.menuBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Menu size={24} color="#D6AD36" />
            </TouchableOpacity>
          </View>
        )}
        <InicioTurnoScreen
          onSuccess={setTurno}
          rutasDisponibles={rutas}
          coloresDisponibles={colores}
          chofer={perfilChofer?.nombre || user?.email || ''}
          folio={perfilChofer?.folio || ''}
        />

        {/* Menú lateral */}
        {menuVisible && (
          <View style={styles.menuOverlay}>
            <TouchableOpacity
              style={styles.menuOverlayBg}
              activeOpacity={1}
              onPress={() => setMenuVisible(false)}
            />
            <View style={styles.menuPanel}>
              <Text style={styles.menuTitle}>Menú</Text>
              <View style={styles.menuDivider} />


              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setMenuVisible(false);
                  setPerfilVisible(true);
                }}
                activeOpacity={0.7}
              >
                <User size={20} color="#D6AD36" />
                <Text style={styles.menuItemText}>Perfil</Text>
                <ChevronRight size={16} color="#9CA3AF" />
              </TouchableOpacity>

              <View style={styles.menuDivider} />

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setMenuVisible(false);
                  setReporteVisible(true);
                }}
                activeOpacity={0.7}
              >
                <AlertTriangle size={20} color="#F59E0B" />
                <Text style={styles.menuItemText}>Reportar problema</Text>
                <ChevronRight size={16} color="#9CA3AF" />
              </TouchableOpacity>

              <View style={styles.menuDivider} />

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setMenuVisible(false);
                  if (onLogout) onLogout();
                }}
                activeOpacity={0.7}
              >
                <LogOut size={20} color="#FF8A80" />
                <Text style={styles.menuItemText}>Cerrar sesión</Text>
                <ChevronRight size={16} color="#9CA3AF" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Modal de perfil */}
        {perfilVisible && (
          <View style={styles.menuOverlay}>
            <TouchableOpacity style={styles.menuOverlayBg} activeOpacity={1} onPress={() => setPerfilVisible(false)} />
            <View style={styles.perfilModalCard}>
              <Text style={styles.menuTitle}>Perfil del Conductor</Text>
              <View style={styles.menuDivider} />
              <View style={styles.perfilRow}><Text style={styles.perfilLabel}>Nombre</Text><Text style={styles.perfilValue}>{perfilChofer?.nombre || user?.email || 'N/A'}</Text></View>
              <View style={styles.perfilRow}><Text style={styles.perfilLabel}>Correo</Text><Text style={styles.perfilValue}>{user?.email || 'N/A'}</Text></View>
              <View style={styles.perfilRow}><Text style={styles.perfilLabel}>Folio</Text><Text style={styles.perfilValue}>{perfilChofer?.folio || 'N/A'}</Text></View>
              <TouchableOpacity style={styles.perfilCloseBtn} onPress={() => setPerfilVisible(false)} activeOpacity={0.8}><Text style={styles.perfilCloseBtnText}>CERRAR</Text></TouchableOpacity>
            </View>
          </View>
        )}

        {/* Modal de reporte */}
        {reporteVisible && (
          <View style={styles.menuOverlay}>
            <TouchableOpacity style={styles.menuOverlayBg} activeOpacity={1} onPress={() => setReporteVisible(false)} />
            <View style={[styles.perfilModalCard, { maxWidth: 520 }]}>
              <Text style={styles.menuTitle}>Reportar problema</Text>
              <Text style={{ color: '#9CA3AF', fontSize: 12, marginTop: 4, marginBottom: 12 }}>Tu reporte se enviará al administrador con la información del turno.</Text>
              <View style={styles.menuDivider} />

              <Text style={styles.perfilLabel}>Tipo de reporte</Text>
              <View style={{ gap: 8, marginBottom: 14 }}>
                {[
                  { id: 'bug', label: 'Falla del sistema', desc: 'Error en la app, botones, GPS o pantalla.' },
                  { id: 'camion_conductor', label: 'Camión / Servicio', desc: 'Problema con la unidad, ruta o servicio.' },
                ].map((cat) => {
                  const active = reporteCategoria === cat.id;
                  return (
                    <TouchableOpacity key={cat.id} style={[styles.addRouteBtnSmall, { justifyContent: 'flex-start', paddingVertical: 12, borderColor: active ? '#D6AD36' : '#3A4149', backgroundColor: active ? '#2B2B2B' : '#1A1F24' }]} onPress={() => setReporteCategoria(cat.id)}>
                      <View>
                        <Text style={[styles.addRouteBtnSmallText, { fontSize: 14 }]}>{cat.label}</Text>
                        <Text style={{ color: '#9CA3AF', fontSize: 11, marginTop: 2 }}>{cat.desc}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.perfilLabel}>Descripción</Text>
              <TextInput
                style={[styles.input, { minHeight: 100, textAlignVertical: 'top', marginBottom: 10 }]}
                value={reporteDesc}
                onChangeText={setReporteDesc}
                placeholder="Describe qué ocurrió, cuándo y dónde..."
                placeholderTextColor="#6B7280"
                multiline
              />

              <View style={{ backgroundColor: '#111417', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#292F35', marginBottom: 12 }}>
                <Text style={{ color: '#D6AD36', fontSize: 11, fontWeight: '700', marginBottom: 4 }}>Datos adjuntos</Text>
                <Text style={{ color: '#9CA3AF', fontSize: 11 }}>Conductor: {perfilChofer?.nombre || user?.email || 'N/A'}</Text>
              </View>

              <TouchableOpacity
                style={[styles.actionBtn, { marginTop: 0, opacity: enviandoReporte ? 0.7 : 1 }]}
                disabled={enviandoReporte}
                onPress={async () => {
                  if (!reporteDesc.trim()) { Alert.alert('Atención','Escribe una descripción del problema.'); return; }
                  setEnviandoReporte(true);
                  try {
                    await enviarReporte({
                      categoria: reporteCategoria,
                      descripcion: reporteDesc,
                      escuelaEmail: ADMIN_EMAIL,
                      usuarioReporta: { uid: user?.uid, nombre: perfilChofer?.nombre || user?.email, email: user?.email, rol: 'chofer', correoEscuela: ADMIN_EMAIL },
                      appOrigen: 'app_choferes',
                      unidadRelacionada: turno ? {
                        id: turno.unidad,
                        numeroEconomico: turno.unidad,
                        placa: turno.placa || turno.unidad,
                        matricula: turno.matricula || null,
                        correoTransporte: turno.correoTransporte || ADMIN_EMAIL,
                        empresaTransporte: turno.empresaTransporte || 'Sindicato Alianza',
                        ruta: turno.ruta,
                        tipo: reporteCategoria === 'bug' ? 'Bug en la app' : 'camion_conductor',
                      } : null,
                      conductorRelacionado: { id: user?.uid, nombre: perfilChofer?.nombre, folio: perfilChofer?.folio },
                      extra: {
                        correoEscuela: ADMIN_EMAIL,
                        correoTransporte: turno?.correoTransporte || ADMIN_EMAIL,
                        empresaTransporte: turno?.empresaTransporte || 'Sindicato Alianza',
                        ruta: turno?.ruta || null,
                      },
                    });
                    setReporteDesc('');
                    setReporteCategoria('bug');
                    setReporteVisible(false);
                    Alert.alert('Reporte enviado', 'Tu reporte fue enviado correctamente al administrador.');
                  } catch (e) {
                    Alert.alert('Error', e?.message || 'No se pudo enviar el reporte.');
                  } finally { setEnviandoReporte(false); }
                }}
              >
                <Text style={styles.actionBtnText}>{enviandoReporte ? 'ENVIANDO...' : 'ENVIAR REPORTE'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.perfilCloseBtn, { marginTop: 10 }]} onPress={() => setReporteVisible(false)} activeOpacity={0.8}>
                <Text style={styles.perfilCloseBtnText}>CANCELAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </SafeAreaView>
    );
  }

  return (
    <QRChoferScreen
      turno={turno}
      gps={gps}
      qrToken={qrToken}
      onFinalizarTurno={finalizarTurno}
      onLogout={onLogout}
    />
  );
}

export { PantallaPrincipal };
