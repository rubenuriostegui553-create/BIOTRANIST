import { initializeApp, getApps, getApp } from "firebase/app";
import {
  initializeFirestore,
  getFirestore,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAatS3yKYmiykW3ESP-yufYVJFT5CjOpBU",
  authDomain: "biotransit-4459c.firebaseapp.com",
  projectId: "biotransit-4459c",
  storageBucket: "biotransit-4459c.firebasestorage.app",
  messagingSenderId: "420123815153",
  appId: "1:420123815153:web:eb90e164f58e8df6fecd50",
};

const app = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

let db;

try {
  db = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
  });
} catch (error) {
  db = getFirestore(app);
}

export { db };
