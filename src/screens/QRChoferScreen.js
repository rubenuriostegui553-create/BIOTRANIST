// Pantalla que muestra el QR del chofer/unidad/ruta.
// Incluye código de verificación y datos necesarios para validación.

import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { collection, doc, getDoc, onSnapshot } from "firebase/firestore";
import { X } from "lucide-react-native";

import Logo from "../components/Logo";
import { COLECCIONES, contenidoQR, nombreDeRuta, nombreDeUnidad } from "../config/Config";
import { db } from "../config/Firebase";

const LOGO_QR = require("../../IMG/LogoQR.png");
const QR_SIZE = 230;
const LOGO_QR_SIZE = 46;


export default function QRChoferScreen({
  turno,
  gps,
  qrToken,
  onFinalizarTurno,
  onLogout,
}) {
  // Contenido que recibe la app del estudiante al escanear:
  // {"unidad":"unidad_05","ruta":"centro","codigoVerificacion":"1234"}
  const qrValue = contenidoQR(turno.unidad, turno.ruta, qrToken);

  // Estado para el modal de alumno escaneado
  const [modalAlumno, setModalAlumno] = useState({
    visible: false,
    foto: null,
    nombre: "",
    valido: false,
  });

  // Auto-cerrar modal después de 1 segundo
  useEffect(() => {
    if (!modalAlumno.visible) return;
    const timer = setTimeout(() => {
      setModalAlumno((prev) => ({ ...prev, visible: false }));
    }, 5000);
    return () => clearTimeout(timer);
  }, [modalAlumno.visible]);



  // El código QR y los datos del turno se publican desde App.js. No se
  // duplica aquí para evitar dos intervalos y no sobrescribir las coordenadas
  // reales que envía Gps.js.

  // Escuchar viajes en tiempo real para detectar cuando alguien escanea el QR
  useEffect(() => {
    if (!turno?.unidad || !db) return undefined;
    let cancelado = false;

    const viajesRef = collection(db, COLECCIONES.viajes || "viajes_uva998811@gmail.com");
    const unsubscribe = onSnapshot(
      viajesRef,
      (snapshot) => {
        if (cancelado) return;
        snapshot.docChanges().forEach(async (change) => {
          if (change.type !== "added") return;
          const viaje = change.doc.data();
          if (Date.now() - (viaje.timestamp || 0) > 10000) return;
          if (viaje.unidad && viaje.unidad !== turno.unidad) return;
          if (viaje.ruta && turno.ruta && viaje.ruta !== turno.ruta && viaje.rutaNombre !== turno.ruta) return;

          try {
            const alumnoDoc = await getDoc(
              doc(db, COLECCIONES.alumnos || "alumnos_uva998811@gmail.com", viaje.matricula)
            );

            // Firestore v9 usa exists() (función), no exists (propiedad).
            if (!alumnoDoc.exists()) {
              setModalAlumno({
                visible: true,
                foto: null,
                valido: false,
                nombre: viaje.nombre || viaje.matricula || "Alumno no encontrado",
              });
              return;
            }

            const alumno = alumnoDoc.data() || {};
            setModalAlumno({
              visible: true,
              valido: true,
              foto: alumno.fotoPerfil || alumno.foto || null,
              nombre: alumno.nombre || viaje.nombre || viaje.matricula,
            });
          } catch (e) {
            console.log("Error buscando alumno:", e?.code || e?.message);
            setModalAlumno({
              visible: true,
              foto: null,
              valido: false,
              nombre: "No se pudo verificar alumno",
            });
          }
        });
      },
      (error) => {
        console.log("Error escuchando viajes:", error?.code || error?.message);
        if (!cancelado) {
          setModalAlumno({ visible: true, foto: null, valido: false, nombre: "Error verificando viajes" });
        }
      }
    );

    return () => {
      cancelado = true;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [turno?.unidad]);



  const modo = gps?.modo;
  const error = gps?.error;
  const activo =
    modo === "segundo_plano" || modo === "primer_plano" || modo === "activo";

  const colorEstado = error ? "#FF5252" : activo ? "#00C853" : "#FFC107";
  const textoEstado = error
    ? "GPS CON ERROR"
    : modo === "segundo_plano"
    ? "GPS ACTIVO · SEGUNDO PLANO"
    : modo === "primer_plano" || modo === "activo"
    ? "GPS ACTIVO · PRIMER PLANO"
    : "CONECTANDO GPS...";

  const ultimaActualizacion = gps?.ultimoEnvio
    ? new Date(gps.ultimoEnvio).toLocaleTimeString("es-MX", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : null;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logo}>
          <Logo width={84} />

          <Text style={styles.subtitle}>
            SISTEMA DE VALIDACIÓN BIOMÉTRICA
          </Text>
        </View>

        <Text style={styles.title}>QR DEL CHOFER</Text>

        <Text style={styles.description}>
          Muestra este código al estudiante para que aborde la unidad.
        </Text>

        <View style={styles.turnoCard}>
          <View style={styles.turnoItem}>
            <Text style={styles.turnoLabel}>UNIDAD</Text>
            <Text style={styles.turnoValue}>{nombreDeUnidad(turno.unidad)}</Text>
          </View>

          <View style={styles.turnoSeparator} />

          <View style={styles.turnoItem}>
            <Text style={styles.turnoLabel}>RUTA</Text>
            <Text style={styles.turnoValue}>{nombreDeRuta(turno.ruta)}</Text>
          </View>
        </View>

        <View style={styles.qrContainer}>
          <QRCode
            value={qrValue}
            size={QR_SIZE}
            backgroundColor="#FFFFFF"
            color="#111111"
            ecl="H"
            logo={LOGO_QR}
            logoSize={LOGO_QR_SIZE}
            logoBackgroundColor="#111111"
            logoMargin={2}
            logoBorderRadius={8}
          />
        </View>

        {!!qrToken && (
          <View style={styles.codeCard}>
            <Text style={styles.codeLabel}>CÓDIGO DE VERIFICACIÓN</Text>

            <View style={styles.codeRow}>
              {[0, 1, 2, 3].map((index) => (
                <View key={index} style={styles.codeDigitBox}>
                  <Text style={styles.codeDigit} selectable>
                    {qrToken[index] ?? ""}
                  </Text>
                </View>
              ))}
            </View>

            <Text style={styles.codeHint}>
              Va dentro del QR. La app del estudiante lo recibe al escanear.
            </Text>
          </View>
        )}

        <View style={styles.statusContainer}>
          <View style={[styles.dot, { backgroundColor: colorEstado }]} />
          <Text style={[styles.statusText, { color: colorEstado }]}>
            {textoEstado}
          </Text>
        </View>

        {ultimaActualizacion && (
          <Text style={styles.info}>
            Última actualización: {ultimaActualizacion}
          </Text>
        )}

        <Text style={styles.info}>
          La ubicación se envía cada 5 segundos.
        </Text>

        {!!error && <Text style={styles.errorText}>{error}</Text>}

        <TouchableOpacity
          style={styles.finalizarBtn}
          onPress={onFinalizarTurno}
          activeOpacity={0.8}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
           <X size={14} color="#FF8A80" />
           <Text style={styles.finalizarBtnText}>FINALIZAR TURNO</Text>
         </View>
        </TouchableOpacity>
      </ScrollView>

      {/* Modal de alumno escaneado */}
      <Modal
        visible={modalAlumno.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalAlumno((prev) => ({ ...prev, visible: false }))}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalAlumnoCard}>
            <Text style={[styles.modalAlumnoTitulo, { color: modalAlumno.valido ? "#00C853" : "#FF5252" }]}>
              {modalAlumno.valido ? "Acceso Permitido" : "Acceso denegado"}
            </Text>

            {modalAlumno.foto ? (
              <Image
                source={{ uri: modalAlumno.foto }}
                style={styles.modalAlumnoFoto}
                resizeMode="contain"
                onError={(e) => console.log("Error cargando imagen:", e.nativeEvent.error)}
              />
            ) : (
              <View style={styles.modalAlumnoFotoPlaceholder}>
                <Text style={styles.modalAlumnoFotoTexto}>Sin foto</Text>
              </View>
            )}

            <Text style={styles.modalAlumnoNombre}>{modalAlumno.nombre}</Text>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111111",
  },
  scroll: {
    flex: 1,
    width: "100%",
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingTop: 36,
    paddingBottom: 28,
  },
  logo: {
    alignItems: "center",
    marginBottom: 16,
  },
  subtitle: {
    color: "#888888",
    fontSize: 7,
    letterSpacing: 1,
    marginTop: 6,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "bold",
  },
  description: {
    color: "#AAAAAA",
    textAlign: "center",
    fontSize: 12,
    marginTop: 8,
    marginBottom: 14,
    maxWidth: 280,
  },
  turnoCard: {
    width: 270,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1A1A1A",
    borderWidth: 1,
    borderColor: "#D6AD36",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    marginBottom: 14,
  },
  turnoItem: {
    flex: 1,
    alignItems: "center",
  },
  turnoSeparator: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: "#333333",
    marginHorizontal: 8,
  },
  turnoLabel: {
    color: "#9CA3AF",
    fontSize: 9,
    fontWeight: "600",
    letterSpacing: 1.2,
  },
  turnoValue: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
    marginTop: 3,
    textAlign: "center",
  },
  qrContainer: {
    width: 270,
    height: 270,
    backgroundColor: "#FFFFFF",
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#00C853",
  },
  qrValue: {
    color: "#666666",
    fontSize: 8,
    marginTop: 6,
    textAlign: "center",
  },
  codeCard: {
    width: 270,
    marginTop: 12,
    alignItems: "center",
    backgroundColor: "#1A1A1A",
    borderWidth: 1,
    borderColor: "#D6AD36",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  codeLabel: {
    color: "#9CA3AF",
    fontSize: 9,
    fontWeight: "600",
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  codeRow: {
    flexDirection: "row",
    gap: 8,
  },
  codeDigitBox: {
    width: 42,
    height: 46,
    borderRadius: 8,
    backgroundColor: "#2B2B2B",
    borderWidth: 1,
    borderColor: "#D6AD36",
    alignItems: "center",
    justifyContent: "center",
  },
  codeDigit: {
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "bold",
    includeFontPadding: false,
  },
  codeHint: {
    color: "#9CA3AF",
    fontSize: 9,
    textAlign: "center",
    marginTop: 7,
  },
  statusContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 14,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginRight: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "bold",
  },
  info: {
    color: "#AAAAAA",
    fontSize: 11,
    marginTop: 8,
    textAlign: "center",
  },
  errorText: {
    color: "#FF8A80",
    fontSize: 11,
    marginTop: 8,
    textAlign: "center",
    maxWidth: 280,
  },
  finalizarBtn: {
    marginTop: 20,
    width: 270,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#2E1E1E",
    borderWidth: 1,
    borderColor: "#FF5252",
  },
  finalizarBtnText: {
    color: "#FF8A80",
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalAlumnoCard: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#1A1A1A",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#D6AD36",
    padding: 24,
    alignItems: "center",
  },
  modalAlumnoTitulo: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 16,
    textAlign: "center",
  },
  modalAlumnoFoto: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: "#D6AD36",
    marginBottom: 12,
  },
  modalAlumnoFotoPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: "#374151",
    backgroundColor: "#2B2B2B",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  modalAlumnoFotoTexto: {
    color: "#9CA3AF",
    fontSize: 12,
  },
  modalAlumnoNombre: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 8,
  },
  modalAlumnoMensaje: {
    color: "#9CA3AF",
    fontSize: 14,
    textAlign: "center",
    marginBottom: 12,
  },
  modalAlumnoDescuento: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  modalAlumnoDescuentoLabel: {
    color: "#9CA3AF",
    fontSize: 14,
  },
  modalAlumnoDescuentoValor: {
    color: "#F87171",
    fontSize: 14,
    fontWeight: "bold",
  },
  modalAlumnoDescuentoActivo: {
    color: "#34D399",
  },
  modalAlumnoBtn: {
    width: "100%",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#2E1E1E",
    borderWidth: 1,
    borderColor: "#FF5252",
  },
  modalAlumnoBtnTexto: {
    color: "#FF8A80",
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 1,
  },
  logoutBtn: {
    marginTop: 12,
    width: 270,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#2E1E1E",
    borderWidth: 1,
    borderColor: "#FF5252",
  },
  logoutBtnText: {
    color: "#FF8A80",
    fontSize: 12,
    fontWeight: "bold",
    letterSpacing: 1,
  },
});
