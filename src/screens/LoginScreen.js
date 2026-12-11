// Pantalla de inicio de sesión.
// - Soporta login de admin por correo (si rol admin real) y chofer por folio.
// - Valida estado activo / motivo de inactividad.
// - Redirige a cambio de contraseña temporal cuando aplica.

import React, { useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { auth, db } from "../config/Firebase";
import Logo from "../components/Logo";
import { User, Lock } from "lucide-react-native";

// --- ICONOS SVG ---

export default function LoginScreen({ onLogin }) {
  const [identificador, setIdentificador] = useState("");
  const [password, setPassword] = useState("");
  const [cargando, setCargando] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const clearFeedback = () => setFeedback((prev) => (prev ? null : prev));

  const handleLogin = async () => {
    const passwordValue = password;
    const identificadorValue = identificador.trim();
    const esCorreo = identificadorValue.includes("@");

    if (!identificadorValue || !passwordValue.trim()) {
      setFeedback({ type: "error", text: esCorreo ? "Ingresa tu correo y contraseña." : "Ingresa tu folio y contraseña." });
      return;
    }

    setFeedback(null);
    setCargando(true);
    try {
      let email = identificadorValue;

      if (!esCorreo) {
        // Conductor: solo escribe folio. Internamente se resuelve el correo
        // registrado para iniciar sesión con Firebase Auth.
        let snap = { empty: true, docs: [] };
        try {
          snap = await getDocs(query(
            collection(db, "usuarios_choferes"),
            where("folio", "==", identificadorValue)
          ));
        } catch (_) {
          // Colección nueva/reglas no desplegadas aún.
        }
        if (snap.empty) {
          // Compatibilidad temporal con datos legacy.
          snap = await getDocs(query(
            collection(db, "usuarios"),
            where("folio", "==", identificadorValue)
          ));
        }
        if (snap.empty) {
          setFeedback({ type: "error", text: "Folio no encontrado." });
          return;
        }
        email = snap.docs[0].data().email;
        if (!email) {
          setFeedback({ type: "error", text: "No se pudo obtener el correo del folio." });
          return;
        }
      }

      const credential = await signInWithEmailAndPassword(auth, email, passwordValue);

      if (esCorreo) {
        // El correo solo permite entrar si la cuenta autenticada tiene rol admin
        // verificable en admins/{uid}. No se concede admin desde el cliente.
        try {
          let data = {};
          let adminDocExists = false;
          try {
            const adminDoc = await getDoc(doc(db, "admins", credential.user.uid));
            adminDocExists = adminDoc.exists();
            if (adminDocExists) data = adminDoc.data() || {};
          } catch (_) {
            // Colección nueva/reglas no desplegadas aún.
          }

          if (!adminDocExists) {
            // Compatibilidad temporal con datos legacy.
            const userDoc = await getDoc(doc(db, "usuarios", credential.user.uid));
            data = userDoc.exists() ? (userDoc.data() || {}) : {};
          }

          const rol = String(data.role || data.rol || "").trim().toLowerCase();
          const esAdmin = (adminDocExists || rol === "admin") && data.activo !== false;

          if (!esAdmin) {
            await signOut(auth);
            setFeedback({ type: "error", text: "Tienes que ingresar con el folio." });
            return;
          }
        } catch (roleError) {
          console.log("No se pudo verificar rol admin:", roleError?.code || roleError?.message);
          await signOut(auth);
          setFeedback({ type: "error", text: "Tienes que ingresar con el folio." });
          return;
        }
      }

      // onAuthStateChanged en App.js maneja la redirección (incluyendo mustChangePassword)
    } catch (e) {
      console.log("Error de inicio de sesión:", e?.code, e?.message);
      let mensaje = "Error al iniciar sesión.";
      if (
        e.code === "auth/invalid-credential" ||
        e.code === "auth/wrong-password" ||
        e.code === "auth/user-not-found"
      ) {
        mensaje = esCorreo ? "Correo o contraseña incorrectos." : "Folio o contraseña incorrectos.";
      } else if (e.code === "auth/invalid-email") {
        mensaje = "El correo no es válido.";
      } else if (e.code === "auth/user-disabled") {
        mensaje = "Esta cuenta está deshabilitada. Contacta al administrador.";
      } else if (e.code === "auth/too-many-requests") {
        mensaje = "Demasiados intentos. Firebase bloqueó temporalmente el acceso; espera unos minutos e intenta de nuevo.";
      } else if (e.code === "auth/network-request-failed") {
        mensaje = "No hay conexión a internet. Revisa tu red e intenta de nuevo.";
      } else if (e.code === "auth/operation-not-allowed") {
        mensaje = "El inicio de sesión con correo y contraseña no está habilitado en Firebase.";
      } else if (e.code) {
        mensaje = `Error al iniciar sesión (${e.code}).`;
      }
      setFeedback({ type: "error", text: mensaje });
    } finally {
      setCargando(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.card}>
          <View style={styles.logoContainer}>
            <Logo width={72} />
            <Text style={styles.logoSubtitle}>SISTEMA DE VALIDACIÓN BIOMÉTRICA</Text>
          </View>

          <Text style={styles.title}>Iniciar Sesión</Text>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", width: "100%", marginBottom: 4 }}>
            <User size={14} color="#D6AD36" />
            <Text style={styles.label}>Folio</Text>
          </View>
          <TextInput
            style={styles.input}
            value={identificador}
            onChangeText={(v) => { setIdentificador(v); if (feedback) setFeedback(null); }}
            placeholder=""
            placeholderTextColor="#6B7280"
            keyboardType="default"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", width: "100%", marginBottom: 4 }}>
            <Lock size={14} color="#D6AD36" />
            <Text style={styles.label}>Contraseña</Text>
          </View>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={(v) => { setPassword(v); if (feedback) setFeedback(null); }}
            placeholder="••••••••"
            placeholderTextColor="#6B7280"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={handleLogin}
            disabled={cargando}
            activeOpacity={0.8}
          >
            {cargando ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.actionBtnText}>INGRESAR</Text>
            )}
          </TouchableOpacity>

          {feedback ? (
            <View
              style={[
                styles.feedbackBox,
                feedback.type === "error" ? styles.feedbackError : styles.feedbackInfo,
              ]}
            >
              <Text style={styles.feedbackText}>{feedback.text}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111111",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#1A1A1A",
    borderRadius: 20,
    padding: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2A2A2A",
  },
  logoContainer: {
    alignItems: "center",
    marginBottom: 8,
  },
  logoSubtitle: {
    color: "#888888",
    fontSize: 7,
    letterSpacing: 1,
    marginTop: 4,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 20,
    textAlign: "center",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 12,
    textAlign: "center",
    marginBottom: 20,
    paddingHorizontal: 10,
  },
  label: {
    color: "#9CA3AF",
    fontSize: 11,
    marginBottom: 4,
    alignSelf: "flex-start",
    width: "100%",
  },
  input: {
    width: "100%",
    backgroundColor: "#2B2B2B",
    borderWidth: 1,
    borderColor: "#D6AD36",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: "#FFFFFF",
    fontSize: 13,
    marginBottom: 14,
  },
  actionBtn: {
    width: "100%",
    backgroundColor: "#00C853",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  actionBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "bold",
    letterSpacing: 1,
  },
  forgotInfo: {
    color: "#9CA3AF",
    fontSize: 12,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 18,
  },
  feedbackBox: {
    width: "100%",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 12,
    borderWidth: 1,
  },
  feedbackError: {
    backgroundColor: "rgba(239,68,68,0.12)",
    borderColor: "rgba(239,68,68,0.35)",
  },
  feedbackInfo: {
    backgroundColor: "rgba(214,173,54,0.12)",
    borderColor: "rgba(214,173,54,0.35)",
  },
  feedbackText: {
    color: "#F5F5F5",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
});
