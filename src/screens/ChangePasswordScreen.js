// Pantalla para cambiar contraseña temporal/actual.
// Se usa cuando el chofer debe actualizar su contraseña (mustChangePassword).

import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../config/Firebase";
import Logo from "../components/Logo";

export default function ChangePasswordScreen({ user, onPasswordChanged }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [cargando, setCargando] = useState(false);

  const mostrarMensaje = async (mensaje, onOk) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") window.alert(mensaje);
      if (onOk) await onOk();
      return;
    }

    await new Promise((resolve) => {
      Alert.alert("BioTransit", mensaje, [
        {
          text: "OK",
          onPress: async () => {
            try {
              if (onOk) await onOk();
            } finally {
              resolve();
            }
          },
        },
      ]);
    });
  };

  const handleChangePassword = async () => {
    // Evitar envíos múltiples mientras se procesa
    if (cargando) return;

    if (!user) {
      mostrarMensaje("No hay usuario autenticado. Vuelve a iniciar sesión.");
      return;
    }

    // Validar campos vacíos
    if (!currentPassword.trim() || !newPassword.trim() || !confirmPassword.trim()) {
      mostrarMensaje("Completa todos los campos.");
      return;
    }

    // Requisitos de seguridad: mínimo 6 caracteres
    if (newPassword.length < 6) {
      mostrarMensaje("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }

    // Evitar que la nueva sea igual a la actual
    if (newPassword === currentPassword) {
      mostrarMensaje("La nueva contraseña debe ser diferente a la actual.");
      return;
    }

    // Verificar coincidencia
    if (newPassword !== confirmPassword) {
      mostrarMensaje("Las contraseñas no coinciden.");
      return;
    }

    setCargando(true);
    try {
      // Re-autenticar con la contraseña actual antes de cambiarla
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);

      // Cambiar la contraseña en Firebase Authentication
      await updatePassword(user, newPassword);

      // Actualizar mustChangePassword en Firestore (documento por uid)
      if (!db) {
        mostrarMensaje("No se pudo actualizar el estado de la cuenta. Intenta nuevamente.");
        return;
      }

      try {
        try {
          await updateDoc(doc(db, "usuarios_choferes", user.uid), {
            mustChangePassword: false,
            passwordChangedAt: Date.now(),
            actualizadoEn: Date.now(),
          });
        } catch (_e) {
          // Compatibilidad temporal con datos legacy.
          await updateDoc(doc(db, "usuarios", user.uid), {
            mustChangePassword: false,
            passwordChangedAt: Date.now(),
            actualizadoEn: Date.now(),
          });
        }
      } catch (e) {
        console.log("No se pudo actualizar mustChangePassword en Firestore", e);
        mostrarMensaje("La contraseña se actualizó, pero no se pudo actualizar el estado de la cuenta. Intenta iniciar sesión nuevamente.");
        return;
      }

      // Mensaje de éxito y luego cerrar sesión / redirigir
      await mostrarMensaje(
        "¡Contraseña actualizada correctamente! Por seguridad, inicia sesión nuevamente con tu nueva contraseña.",
        async () => {
          if (onPasswordChanged) await onPasswordChanged();
        }
      );
    } catch (e) {
      console.log("Error al cambiar contraseña:", e?.code, e?.message);
      let mensaje = "No se pudo actualizar la contraseña. Verifica tu contraseña actual e inténtalo nuevamente.";
      if (e?.code === "auth/wrong-password" || e?.code === "auth/invalid-credential") {
        mensaje = "Contraseña actual incorrecta.";
      } else if (e?.code === "auth/weak-password") {
        mensaje = "La nueva contraseña es muy débil. Usa al menos 6 caracteres.";
      } else if (e?.code === "auth/requires-recent-login") {
        mensaje = "Sesión expirada. Vuelve a iniciar sesión.";
      } else if (e?.code === "auth/too-many-requests") {
        mensaje = "Demasiados intentos. Inténtalo más tarde.";
      }
      mostrarMensaje(mensaje);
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

          <Text style={styles.title}>Cambiar Contraseña</Text>
          <Text style={styles.subtitle}>
            Es tu primer inicio de sesión. Debes cambiar tu contraseña temporal.
          </Text>

          <Text style={styles.label}>Contraseña actual (temporal)</Text>
          <TextInput
            style={styles.input}
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="bio + tu folio"
            placeholderTextColor="#6B7280"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!cargando}
          />

          <Text style={styles.label}>Nueva contraseña</Text>
          <TextInput
            style={styles.input}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Mínimo 6 caracteres"
            placeholderTextColor="#6B7280"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!cargando}
          />

          <Text style={styles.label}>Confirmar contraseña</Text>
          <TextInput
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Repite la contraseña"
            placeholderTextColor="#6B7280"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!cargando}
          />

          <TouchableOpacity
            style={[styles.actionBtn, cargando && { opacity: 0.6 }]}
            onPress={handleChangePassword}
            disabled={cargando}
            activeOpacity={0.8}
          >
            {cargando ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.actionBtnText}>CAMBIAR CONTRASEÑA</Text>
            )}
          </TouchableOpacity>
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
    marginBottom: 12,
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
});