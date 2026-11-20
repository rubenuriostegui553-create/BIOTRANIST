import React, { useEffect } from "react";
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { doc, setDoc } from "firebase/firestore";

import Logo from "./Logo";
import { contenidoQR, nombreDeRuta, nombreDeUnidad } from "./Config";
import { db } from "./Firebase";

const GLOBAL_GPS = "flotilla_global_v2";

const LOGO_QR = require("./IMG/LogoQR.png");
const QR_SIZE = 230;
const LOGO_QR_SIZE = 46;

export default function QRChoferScreen({
  turno,
  gps,
  qrToken,
  onFinalizarTurno,
}) {
  // Contenido que recibe la app del estudiante al escanear:
  // {"unidad":"unidad_05","ruta":"centro","codigoVerificacion":"1234"}
  const qrValue = contenidoQR(turno.unidad, turno.ruta, qrToken);



  useEffect(() => {
    if (!turno?.unidad || !qrToken || !db) return undefined;
    let cancelado = false;

    const guardarCodigo = async () => {
      try {
        if (cancelado) return;
        await setDoc(
          doc(db, GLOBAL_GPS, turno.unidad),
          {
            color: turno.color || "Azul",
            rutaActual: nombreDeRuta(turno.ruta),
            ruta: nombreDeRuta(turno.ruta),
            codigoVerificacion: qrToken,
            estado: "En movimiento",
            coordenadas: { lat: 24.0277, lng: -104.6531 },
            timestamp: Date.now(),
            ultimaActualizacion: Date.now(),
          },
          { merge: true }
        );
      } catch (e) {
        console.log("No se pudo guardar codigoVerificacion en Firestore", e);
      }
    };

    guardarCodigo();
    const intervalo = setInterval(guardarCodigo, 10000);

    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, [turno?.unidad, turno?.ruta, turno?.color, qrToken]);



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
          <Text style={styles.finalizarBtnText}>FINALIZAR TURNO</Text>
        </TouchableOpacity>
      </ScrollView>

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
    borderColor: "#D4AF37",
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
    borderColor: "#D4AF37",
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
    borderColor: "#D4AF37",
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
    borderColor: "#D4AF37",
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
    borderColor: "#D4AF37",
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
  testBtn: {
    marginTop: 12,
    width: 270,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#1E293B",
    borderWidth: 1,
    borderColor: "#3B82F6",
  },
  testBtnText: {
    color: "#93C5FD",
    fontSize: 12,
    fontWeight: "600",
  },
});
