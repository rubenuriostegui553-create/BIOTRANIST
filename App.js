import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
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
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { doc, setDoc } from 'firebase/firestore';

import Logo from './Logo';
import QRChoferScreen from './QRChoferScreen';
import RouteSelectField from './RouteSelectField';
import {
  COLORES_UNIDAD,
  PALETA_HEX,
  NIPS_UNIDADES,
  UNIDADES,
  getRutas,
  nombreDeRuta,
  nombreDeUnidad,
  setRutas,
} from './Config';
import { db } from './Firebase';
import { iniciarGPS } from './Gps';
import { useTokenDiario } from './Token';
import { agregarRuta, agregarColor, cargarRutas, cargarColores, suscribirRutas } from './RutasService';

// --- COMPONENTE CÍRCULO NIP ---
const NipCircle = ({ isFilled }) => (
  <Svg width={44} height={44} viewBox="0 0 70 70" fill="none">
    <Circle
      cx="35"
      cy="35"
      r="34"
      stroke={isFilled ? '#070707' : '#9CA3AF'}
      strokeWidth="2"
      fill={isFilled ? '#f1f1eb' : 'none'}
    />
  </Svg>
);

// --- SELECTOR (UNIDAD / RUTA) ---
function SelectField({ label, valueId, options, onChange }) {
  const [abierto, setAbierto] = useState(false);
  const actual = options.find((opcion) => opcion.id === valueId);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>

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
                      <Text style={styles.modalCheck}>✓</Text>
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
function InicioTurnoScreen({ onSuccess, rutasDisponibles = [], coloresDisponibles = [], onAgregarRuta, onAgregarColor }) {
  const [nip, setNip] = useState('');
  const [unidad, setUnidad] = useState('unidad_05');
  const [ruta, setRuta] = useState(rutasDisponibles[0]?.id || 'centro');
  const maxNipLength = 4;
  const [modalRutaVisible, setModalRutaVisible] = useState(false);
  const [modalColorVisible, setModalColorVisible] = useState(false);
  const [nuevaRuta, setNuevaRuta] = useState('');
  const [colorRuta, setColorRuta] = useState(coloresDisponibles[0]?.nombre || 'Azul');
  const [guardandoRuta, setGuardandoRuta] = useState(false);
  const [guardandoColor, setGuardandoColor] = useState(false);
  const [nuevoColor, setNuevoColor] = useState('');
  const [hexColor, setHexColor] = useState('#3B82F6');
  const [rutasLista, setRutasLista] = useState(rutasDisponibles.length > 0 ? rutasDisponibles : getRutas());
  const rutas = rutasLista.length > 0 ? rutasLista : getRutas();
  const colores = coloresDisponibles.length > 0 ? coloresDisponibles : [];
  const coloresOpciones = colores.length > 0 ? colores.map((c) => ({ id: c.nombre, nombre: c.nombre })) : COLORES_UNIDAD;

  useEffect(() => {
    let activo = true;
    cargarRutas()
      .then((cargadas) => {
        if (!activo) return;
        if (Array.isArray(cargadas) && cargadas.length > 0) {
          setRutas(cargadas);
          setRutasLista(cargadas);
          if (!cargadas.find((r) => r.id === ruta)) {
            setRuta(cargadas[0].id);
          }
        }
      })
      .catch((e) => {
        console.log("Error cargando rutas desde inicio", e);
      });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    if (rutasDisponibles.length > 0) {
      setRutasLista(rutasDisponibles);
    }
  }, [rutasDisponibles]);

  useEffect(() => {
    if (rutasLista.length > 0 && !rutasLista.find((r) => r.id === ruta)) {
      setRuta(rutasLista[0].id);
    }
  }, [rutasLista]);

  useEffect(() => {
    if (colores.length > 0 && !colores.find((c) => c.nombre === colorRuta)) {
      setColorRuta(colores[0].nombre);
    }
  }, [colores]);

  const handleKeyPress = (num) => {
    if (nip.length < maxNipLength) {
      setNip((prev) => prev + num);
    }
  };

  const handleBackspace = () => {
    setNip((prev) => prev.slice(0, -1));
  };

  const handleAgregarRuta = async () => {
    const nombre = nuevaRuta.trim();
    if (!nombre) {
      Alert.alert('Atención', 'Escribe el nombre de la ruta.');
      return;
    }
    if (nombre.length < 3) {
      Alert.alert('Atención', 'El nombre debe tener al menos 3 caracteres.');
      return;
    }

    setGuardandoRuta(true);
    try {
      const creada = await agregarRuta(nombre, colorRuta);
      const cargadas = await cargarRutas();
      setRutas(cargadas);
      setRutasLista(cargadas);
      if (onAgregarRuta) {
        await onAgregarRuta();
      }
      setRuta(creada.id);
      setNuevaRuta('');
      setColorRuta('Azul');
      setModalRutaVisible(false);
      Alert.alert('Ruta guardada', `La ruta "${creada.nombre}" se guardó correctamente.`);
    } catch (e) {
      Alert.alert('Error', e?.message || 'No se pudo agregar la ruta.');
    } finally {
      setGuardandoRuta(false);
    }
  };

  const handleIniciarTurno = async () => {
    if (nip.length !== maxNipLength) {
      Alert.alert('Atención', 'Por favor ingresa un NIP de 4 dígitos.');
      return;
    }

    const unidadDelNip = NIPS_UNIDADES[nip];

    if (!unidadDelNip) {
      Alert.alert('NIP incorrecto', 'El NIP ingresado no es válido.', [
        {
          text: 'OK',
          onPress: () => setNip(''),
        },
      ]);
      return;
    }

    if (unidadDelNip !== unidad) {
      Alert.alert(
        'NIP incorrecto',
        'El NIP no corresponde a la unidad seleccionada. Verifica tu NIP y la unidad.',
        [
          {
            text: 'OK',
            onPress: () => setNip(''),
          },
        ]
      );
      return;
    }

    try {
      if (db) {
        const rutaSel = rutas.find((r) => r.id === ruta);
        const colorSel = rutaSel?.color || "Azul";

        await setDoc(
          doc(db, 'flotilla_global_v2', unidad),
          {
            color: colorSel,
            rutaActual: nombreDeRuta(ruta),
            ruta: nombreDeRuta(ruta),
            estado: 'En movimiento',
            coordenadas: { lat: 24.0277, lng: -104.6531 },
            codigoVerificacion: qrToken,
            timestamp: Date.now(),
            ultimaActualizacion: Date.now(),
          },
          { merge: true }
        );
      }
    } catch (e) {
      console.log('No se pudo preparar el documento de unidad en Firestore', e);
    }

    const rutaSel = rutas.find((r) => r.id === ruta);
    onSuccess({ unidad, ruta, color: rutaSel?.color || "Azul" });
  };

  const keypadMatrix = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['', '0', 'delete'],
  ];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        style={styles.inicioScroll}
        contentContainerStyle={styles.inicioScrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.logoContainer}>
            <Logo width={72} />
            <Text style={styles.logoSubtitle}>
              SISTEMA DE VALIDACIÓN BIOMÉTRICA
            </Text>
          </View>

          <Text style={styles.title}>Inicio de Turno - Operador</Text>

          <View style={styles.selectRow}>
            <SelectField
              label="Unidad"
              valueId={unidad}
              options={UNIDADES}
              onChange={setUnidad}
            />

            <RouteSelectField
              label="Ruta"
              valueId={ruta}
              options={rutas}
              onChange={setRuta}
              styles={styles}
              colores={coloresDisponibles}
            />
          </View>

          <View style={styles.addRouteRow}>
            <TouchableOpacity
              style={styles.addRouteBtnSmall}
              onPress={() => setModalRutaVisible(true)}
              activeOpacity={0.8}
            >
              <Text style={styles.addRouteBtnSmallText}>+ Agregar ruta</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.nipLabel}>Ingresa tu NIP de seguridad</Text>

          <View style={styles.nipDisplay}>
            {[0, 1, 2, 3].map((index) => (
              <NipCircle key={index} isFilled={index < nip.length} />
            ))}
          </View>

          {/* TECLADO NUMÉRICO */}
          <View style={styles.keypad}>
            {keypadMatrix.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.keypadRow}>
                {row.map((item, colIndex) => {
                  if (item === '') {
                    return <View key={colIndex} style={styles.keyBtnEmpty} />;
                  }

                  if (item === 'delete') {
                    return (
                      <TouchableOpacity
                        key={colIndex}
                        style={[styles.keyBtn, styles.deleteBtn]}
                        onPress={handleBackspace}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.deleteText}>⌫</Text>
                      </TouchableOpacity>
                    );
                  }

                  return (
                    <TouchableOpacity
                      key={colIndex}
                      style={styles.keyBtn}
                      onPress={() => handleKeyPress(item)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.keyText}>{item}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={handleIniciarTurno}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnText}>INICIAR TURNO</Text>
          </TouchableOpacity>

          <Text style={styles.helpText}>
            Al iniciar el turno se compartirá la ubicación de la unidad cada 5
            segundos.
          </Text>
        </View>
      </ScrollView>

      <Modal
        visible={modalRutaVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalRutaVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setModalRutaVisible(false)}
          />
          <ScrollView
            style={[styles.modalCard, { maxHeight: 520 }]}
            contentContainerStyle={{ padding: 16 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.modalTitle}>AGREGAR NUEVA RUTA</Text>
            <Text style={styles.modalLabel}>Nombre de la ruta</Text>
            <TextInput
              style={styles.input}
              value={nuevaRuta}
              onChangeText={setNuevaRuta}
              placeholder="Ej. Colonia Centro"
              placeholderTextColor="#6B7280"
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="done"
            />
            <View style={{ width: '100%', marginBottom: 12 }}>
              <SelectField
                label="Color de la ruta"
                valueId={colorRuta}
                options={coloresOpciones}
                onChange={setColorRuta}
              />
            </View>
            <TouchableOpacity
              style={styles.addRouteBtnSmall}
              onPress={() => setModalColorVisible(true)}
              activeOpacity={0.8}
            >
              <Text style={styles.addRouteBtnSmallText}>+ Agregar color</Text>
            </TouchableOpacity>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnSecondary]}
                onPress={() => {
                  setNuevaRuta('');
                  setColorRuta('Azul');
                  setModalRutaVisible(false);
                }}
                disabled={guardandoRuta}
                activeOpacity={0.8}
              >
                <Text style={styles.modalBtnSecondaryText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnPrimary]}
                onPress={handleAgregarRuta}
                disabled={guardandoRuta}
                activeOpacity={0.8}
              >
                {guardandoRuta ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnPrimaryText}>Guardar</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal para agregar color */}
      <Modal
        visible={modalColorVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalColorVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setModalColorVisible(false)}
          />
          <ScrollView
            style={[styles.modalCard, { maxHeight: 420 }]}
            contentContainerStyle={{ padding: 16 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.modalTitle}>AGREGAR NUEVO COLOR</Text>
            <Text style={styles.modalLabel}>Nombre del color</Text>
            <TextInput
              style={styles.input}
              value={nuevoColor}
              onChangeText={setNuevoColor}
              placeholder="Ej. Turquesa"
              placeholderTextColor="#6B7280"
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="done"
            />
            <Text style={styles.modalLabel}>Código HEX</Text>
            <TextInput
              style={styles.input}
              value={hexColor}
              onChangeText={setHexColor}
              placeholder="#3B82F6"
              placeholderTextColor="#6B7280"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {PALETA_HEX.map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: hex,
                    borderWidth: hexColor === hex ? 2 : 1,
                    borderColor: hexColor === hex ? '#D4AF37' : '#374151',
                  }}
                  onPress={() => setHexColor(hex)}
                />
              ))}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnSecondary]}
                onPress={() => {
                  setNuevoColor('');
                  setHexColor('#3B82F6');
                  setModalColorVisible(false);
                }}
                disabled={guardandoColor}
                activeOpacity={0.8}
              >
                <Text style={styles.modalBtnSecondaryText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnPrimary]}
                onPress={async () => {
                  setGuardandoColor(true);
                  try {
                    const creado = await agregarColor(nuevoColor, hexColor);
                    if (onAgregarColor) await onAgregarColor();
                    setColorRuta(creado.nombre);
                    setNuevoColor('');
                    setHexColor('#3B82F6');
                    setModalColorVisible(false);
                    Alert.alert('Color guardado', `El color "${creado.nombre}" se guardó correctamente.`);
                  } catch (e) {
                    Alert.alert('Error', e?.message || 'No se pudo agregar el color.');
                  } finally {
                    setGuardandoColor(false);
                  }
                }}
                disabled={guardandoColor}
                activeOpacity={0.8}
              >
                {guardandoColor ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnPrimaryText}>Guardar</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// --- COMPONENTE PRINCIPAL ---
export default function App() {
  const [turno, setTurno] = useState(null);
  const [gps, setGps] = useState({
    modo: 'conectando',
    ultimoEnvio: null,
    error: null,
  });
  const detenerGpsRef = useRef(null);
  const [rutas, setRutasLista] = useState(getRutas());
  const [colores, setColoresLista] = useState([]);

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
  const { token: qrToken, renovar: renovarToken } = useTokenDiario();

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

  const finalizarTurno = useCallback(() => {
    Alert.alert(
      'Finalizar turno',
      'Se dejará de compartir la ubicación de la unidad.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Finalizar',
          style: 'destructive',
          onPress: async () => {
            try {
              if (db && turno?.unidad) {
                await setDoc(
                  doc(db, 'flotilla_global_v2', turno.unidad),
                  {
                    estado: 'Fuera de servicio',
                    ultimaActualizacion: Date.now(),
                  },
                  { merge: true }
                );
              }
            } catch (e) {
              console.log('No se pudo marcar unidad como fuera de servicio', e);
            }
            setTurno(null);
          },
        },
      ]
    );
  }, [turno]);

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

  if (!turno) {
    return (
      <InicioTurnoScreen
        onSuccess={setTurno}
        rutasDisponibles={rutas}
        coloresDisponibles={colores}
        onAgregarRuta={refrescarRutas}
        onAgregarColor={refrescarColores}
      />
    );
  }

  return (
    <QRChoferScreen
      turno={turno}
      gps={gps}
      qrToken={qrToken}
      onFinalizarTurno={finalizarTurno}
    />
  );
}

// --- ESTILOS ---
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111111',
    justifyContent: 'center',
    alignItems: 'center',
  },
  inicioScroll: {
    flex: 1,
    width: '100%',
  },
  inicioScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1A1A1A',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 8,
  },
  logoSubtitle: {
    color: '#888888',
    fontSize: 7,
    letterSpacing: 1,
    marginTop: 4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
    textAlign: 'center',
  },
  selectRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginBottom: 12,
  },
  field: {
    flex: 1,
  },
  addRouteRow: {
    width: '100%',
    alignItems: 'flex-end',
    marginBottom: 12,
  },
  addRouteBtnSmall: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D4AF37',
    backgroundColor: '#242424',
  },
  addRouteBtnSmallText: {
    color: '#D4AF37',
    fontSize: 10,
    fontWeight: '600',
  },
  label: {
    color: '#9CA3AF',
    fontSize: 11,
    marginBottom: 4,
  },
  selectMock: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#2B2B2B',
    borderWidth: 1,
    borderColor: '#D4AF37',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  selectText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    marginRight: 4,
  },
  selectIcon: {
    color: '#D4AF37',
    fontSize: 13,
  },
  nipLabel: {
    color: '#D1D5DB',
    fontSize: 12,
    marginBottom: 8,
  },
  nipDisplay: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
    marginBottom: 16,
  },
  keypad: {
    width: '100%',
    maxWidth: 270,
    marginBottom: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  keyBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#242426',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
  },
  keyBtnEmpty: {
    width: 62,
    height: 62,
  },
  keyText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '500',
  },
  deleteBtn: {
    backgroundColor: '#2E1E1E',
  },
  deleteText: {
    color: '#E57373',
    fontSize: 20,
    fontWeight: 'bold',
  },
  actionBtn: {
    width: '100%',
    backgroundColor: '#00C853',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  helpText: {
    color: '#777777',
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 280,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    maxHeight: 520,
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D4AF37',
    padding: 16,
  },
  modalTitle: {
    color: '#D4AF37',
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 1,
    marginBottom: 10,
    textAlign: 'center',
  },
  modalList: {
    maxHeight: 320,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 4,
  },
  modalOptionActive: {
    backgroundColor: '#2B2B2B',
  },
  modalOptionText: {
    color: '#D1D5DB',
    fontSize: 14,
  },
  modalOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  modalCheck: {
    color: '#00C853',
    fontSize: 15,
    fontWeight: 'bold',
  },
  modalClose: {
    alignItems: 'center',
    paddingTop: 12,
  },
  modalCloseText: {
    color: '#9CA3AF',
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  colorDotLarge: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  routeGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 6,
    marginBottom: 2,
  },
  routeGroupHeaderText: {
    color: "#D4AF37",
    fontSize: 11,
    fontWeight: "bold",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  routeItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginBottom: 2,
  },
  routeItemText: {
    color: "#D1D5DB",
    fontSize: 13,
    flex: 1,
    marginRight: 8,
  },

  modalLabel: {
    color: '#9CA3AF',
    fontSize: 11,
    marginBottom: 6,
  },
  input: {
    width: '100%',
    backgroundColor: '#2B2B2B',
    borderWidth: 1,
    borderColor: '#D4AF37',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: '#FFFFFF',
    fontSize: 13,
    marginBottom: 14,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnSecondary: {
    backgroundColor: '#242426',
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  modalBtnSecondaryText: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '600',
  },
  modalBtnPrimary: {
    backgroundColor: '#00C853',
  },
  modalBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
});
