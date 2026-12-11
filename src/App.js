// Punto principal de la app (root).
// Aquí se maneja la sesión/auth y se decide qué pantalla mostrar.
// El diseño/flujo de la app del chofer se renderiza desde ./screens/ChoferScreen.

import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity,
  StatusBar, Platform, ActivityIndicator, Alert
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';

import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

import { ADMIN_EMAIL, COLECCION_ADMINS, COLECCION_USUARIOS_CHOFERES, COLECCION_USUARIOS_LEGACY } from './config/Config';
import { auth, db } from './config/Firebase';
import LoginScreen from './screens/LoginScreen';
import ChangePasswordScreen from './screens/ChangePasswordScreen';
import AdminScreen from './screens/AdminScreen';
import { PantallaPrincipal } from './screens/ChoferScreen';
import { styles } from './styles/appStyles';

const _nativeAlert = (globalThis.Alert?.alert ? globalThis.Alert.alert.bind(globalThis.Alert) : () => {});
let _setGlobalAlert = null;
globalThis.Alert = {
  alert: (title, message, buttons) => {
    if (_setGlobalAlert) { _setGlobalAlert({ title, message, buttons: buttons || [{ text: 'OK' }] }); }
    else { _nativeAlert(title, message, buttons); }
  }
};

function GlobalAlertModal({ alert, onClose }) {
  if (!alert) return null;
  const btns = alert.buttons && alert.buttons.length ? alert.buttons : [{ text: 'OK' }];
  return (
    <View style={{ position:'absolute', top:0, left:0, right:0, bottom:0, backgroundColor:'rgba(0,0,0,0.6)', justifyContent:'center', alignItems:'center', zIndex:99999, elevation:99999 }}>
      <View style={{ backgroundColor:'#1A1D21', borderRadius:16, padding:24, width:'85%', maxWidth:360, borderWidth:1, borderColor:'#2A2D31' }}>
        {!!alert.title && <Text style={{ color:'#D6AD36', fontSize:17, fontWeight:'700', marginBottom:8 }}>{alert.title}</Text>}
        {!!alert.message && <Text style={{ color:'#F5F5F5', fontSize:14, lineHeight:20, marginBottom:20 }}>{String(alert.message)}</Text>}
        <View style={{ flexDirection:'row', justifyContent:'flex-end', gap:12 }}>
          {btns.map((btn, i) => {
            const isCancel = btn.style === 'cancel';
            return (
              <TouchableOpacity key={i} onPress={() => { onClose(); btn.onPress && btn.onPress(); }}
                style={{ paddingVertical:10, paddingHorizontal:20, borderRadius:8, backgroundColor: isCancel ? '#2A2D31' : '#D6AD36' }}>
                <Text style={{ color: isCancel ? '#F5F5F5' : '#0B0D0F', fontWeight:'700', fontSize:14 }}>{btn.text || 'OK'}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function App() {
  const [globalAlert, setGlobalAlert] = useState(null);
  _setGlobalAlert = setGlobalAlert;
  const [logueado, setLogueado] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [usuarioActual, setUsuarioActual] = useState(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let mounted = true;
    const safety = setTimeout(() => {
      if (mounted) {
        setLogueado(false);
        setIsAdmin(false);
        setMustChangePassword(false);
        setUsuarioActual(null);
        setLoading(false);
      }
    }, 7000);

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      setLoading(true);
      setLoadingMessage('Verificando sesión...');
      try {
        if (!user) {
          setLogueado(false);
          setIsAdmin(false);
          setMustChangePassword(false);
          setUsuarioActual(null);
          return;
        }

        let perfil = null;
        try {
          setLoadingMessage('Cargando perfil...');
          const [adminSnap, choferSnap, legacySnap] = await Promise.all([
            getDoc(doc(db, COLECCION_ADMINS, user.uid)),
            getDoc(doc(db, COLECCION_USUARIOS_CHOFERES, user.uid)),
            getDoc(doc(db, COLECCION_USUARIOS_LEGACY, user.uid)),
          ]);
          if (adminSnap.exists()) perfil = { id: adminSnap.id, ...adminSnap.data(), rol: 'admin' };
          else if (choferSnap.exists()) perfil = { id: choferSnap.id, ...choferSnap.data(), rol: 'chofer' };
          else if (legacySnap.exists()) perfil = { id: legacySnap.id, ...legacySnap.data() };
        } catch (e) {
          console.log('Error cargando perfil de sesión', e?.code || e?.message);
        }

        const rol = String(perfil?.rol || perfil?.role || '').trim().toLowerCase();
        const adminByEmail = String(user.email || '').trim().toLowerCase() === String(ADMIN_EMAIL || '').trim().toLowerCase();
        const admin = rol === 'admin' || (adminByEmail && rol !== 'chofer' && perfil?.rol !== 'usuario');
        const activo = perfil?.activo !== false;
        const pwdTemp = perfil?.mustChangePassword === true && !admin;

        if (!activo) {
          Alert.alert('Cuenta desactivada', 'Tu cuenta fue desactivada. Contacta al administrador.');
          await signOut(auth);
          setLogueado(false);
          setIsAdmin(false);
          setMustChangePassword(false);
          setUsuarioActual(null);
          return;
        }

        setUsuarioActual(user);
        setIsAdmin(admin);
        setMustChangePassword(!!pwdTemp);
        setLogueado(true);
      } finally {
        if (mounted) setLoading(false);
        setLoadingMessage('');
      }
    });

    return () => { mounted = false; clearTimeout(safety); unsub(); };
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setUsuarioActual(null);
      setMustChangePassword(false);
      setIsAdmin(false);
      setLogueado(false);
    } catch (error) {
      console.log('Error al cerrar sesi??n: ', error.message);
    }
  };

  if (loading) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.loadingScreen}>
          <StatusBar barStyle="light-content" backgroundColor="#0B0D0F" />
          <View style={styles.loadingCard}>
            <View style={styles.loadingIconWrap}>
              <ActivityIndicator size="large" color="#D6AD36" />
            </View>
            <Text style={styles.loadingBrand}>BioTransit</Text>
            <Text style={styles.loadingTitle}>Cargando</Text>
            <Text style={styles.loadingSubtitle}>{loadingMessage || 'Preparando la aplicacion...'}</Text>
            <View style={styles.loadingDotsRow}>
              <View style={[styles.loadingDot, styles.loadingDotActive]} />
              <View style={styles.loadingDot} />
              <View style={styles.loadingDot} />
            </View>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (logueado && isAdmin && usuarioActual) {
    if (Platform.OS === 'web') {
      return <AdminScreen user={usuarioActual} onLogout={handleLogout} />;
    }
    return (
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0B0D0F' }}>
          <StatusBar barStyle="light-content" backgroundColor="#0B0D0F" />
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
            <Text style={{ color: '#F5F5F5', fontSize: 18, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 }}>Panel de administración</Text>
            <Text style={{ color: '#9CA3AF', textAlign: 'center', marginBottom: 16 }}>El panel de administración solo está disponible en la versión web.</Text>
            <TouchableOpacity style={{ backgroundColor: '#D6AD36', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 }} onPress={handleLogout}>
              <Text style={{ color: '#0B0D0F', fontWeight: 'bold' }}>Cerrar sesión</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (logueado && mustChangePassword && usuarioActual) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0B0D0F' }}>
          <StatusBar barStyle="light-content" backgroundColor="#0B0D0F" />
          <ChangePasswordScreen
            user={usuarioActual}
            onDone={() => setMustChangePassword(false)}
            onLogout={handleLogout}
          />
          <GlobalAlertModal alert={globalAlert} onClose={() => setGlobalAlert(null)} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1 }}>
        <StatusBar barStyle="light-content" backgroundColor="#0B0D0F" />
        {logueado
          ? <PantallaPrincipal user={usuarioActual} onLogout={handleLogout} />
          : <LoginScreen onLogin={() => {}} onNavigateToRegistro={() => {}} />
        }
        <GlobalAlertModal alert={globalAlert} onClose={() => setGlobalAlert(null)} />
      </View>
    </SafeAreaProvider>
  );
}
