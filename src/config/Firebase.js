
// Inicialización de Firebase para BioTransit.
// - Firebase Authentication principal y secundaria.
// - Firestore.
// - Firebase Storage.

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// Configuración actual de Firebase.
const firebaseConfig = {
  apiKey: "AIzaSyAatS3yKYmiykW3ESP-yufYVJFT5CjOpBU",
  authDomain: "biotransit-4459c.firebaseapp.com",
  projectId: "biotransit-4459c",
  storageBucket: "biotransit-4459c.firebasestorage.app",
  messagingSenderId: "420123815153",
  appId: "1:420123815153:web:eb90e164f58e8df6fecd50",
  measurementId: "G-7WBE5RG28L"
};

// ==========================================
// APLICACIÓN PRINCIPAL
// ==========================================

const app = getApps().some(a => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);

// ==========================================
// AUTHENTICATION PRINCIPAL
// ==========================================

const auth = getAuth(app);

// ==========================================
// FIRESTORE
// ==========================================

const db = getFirestore(app);

// ==========================================
// STORAGE
// ==========================================

const storage = getStorage(app);

// ==========================================
// APLICACIÓN SECUNDARIA
// ==========================================

const secondaryApp = getApps().find(a => a.name === 'Secondary')
  ? getApp('Secondary')
  : initializeApp(firebaseConfig, 'Secondary');

// AUTHENTICATION SECUNDARIO
const secondaryAuth = getAuth(secondaryApp);

// ==========================================
// EXPORTACIONES
// ==========================================

export {
  app,
  auth,
  db,
  storage,
  secondaryApp,
  secondaryAuth
};
