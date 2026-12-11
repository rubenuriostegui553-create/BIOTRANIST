// Pantalla de registro de usuarios (flujo de creación de cuenta).
// Nota: la lógica de permisos/rol real se valida en servidor/reglas, no en cliente.

import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../config/Firebase";
import Logo from "../components/Logo";

export default function RegistroScreen({ onRegistro }) {
  const [folio, setFolio] = useState("");
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cargando, setCargando] = useState(false);

  const handleRegistro = async () => {
    if (!folio.trim() || !nombre.trim() || !email.trim() || !password.trim()) {
      Alert.alert("Atención", "Completa todos los campos.");
      return;
    }
    if (password.length < 6) {
      Alert.alert("Atención", "La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setCargando(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const user = cred.user;

      // El registro público nunca asigna rol admin. Los permisos se elevan
      // solamente desde el panel admin con reglas Firestore isAdmin().
      const role = "chofer";

      // Firebase Auth guarda la contraseña de forma segura. No se persiste
      // contraseña, contraseña temporal ni passwordHash en Firestore.
      await setDoc(doc(db, "usuarios_choferes", user.uid), {
        uid: user.uid,
        folio: folio.trim(),
        email: email.trim(),
        nombre: nombre.trim(),
        role,
        activo: true,
        mustChangePassword: false,
        timestamp: Date.now(),
      });

      Alert.alert("Éxito", "Cuenta creada correctamente.");
      if (onRegistro) onRegistro(user, role);
    } catch (e) {
      let mensaje = "Error al crear cuenta.";
      if (e.code === "auth/email-already-in-use") mensaje = "El correo ya está registrado.";
      else if (e.code === "auth/invalid-email") mensaje = "Correo inválido.";
      else if (e.code === "auth/weak-password") mensaje = "La contraseña es muy débil.";
      Alert.alert("Error", mensaje);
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

          <Text style={styles.title}>Crear Cuenta</Text>

          <Text style={styles.label}>Folio</Text>
          <TextInput
            style={styles.input}
            value={folio}
            onChangeText={setFolio}
            placeholder="Tu número de folio"
            placeholderTextColor="#6B7280"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>Nombre completo</Text>
          <TextInput
            style={styles.input}
            value={nombre}
            onChangeText={setNombre}
            placeholder="Tu nombre"
            placeholderTextColor="#6B7280"
            autoCapitalize="words"
          />

          <Text style={styles.label}>Correo electrónico</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="correo@ejemplo.com"
            placeholderTextColor="#6B7280"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>Contraseña</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Mínimo 6 caracteres"
            placeholderTextColor="#6B7280"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={handleRegistro}
            disabled={cargando}
            activeOpacity={0.8}
          >
            {cargando ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.actionBtnText}>REGISTRAR</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkBtn}
            onPress={() => {
              if (onRegistro) onRegistro(null, "login");
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.linkText}>¿Ya tienes cuenta? Inicia sesión</Text>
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
    marginBottom: 20,
    textAlign: "center",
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
  linkBtn: {
    marginTop: 16,
    paddingVertical: 8,
  },
  linkText: {
    color: "#3B82F6",
    fontSize: 12,
    textDecorationLine: "underline",
  },
});