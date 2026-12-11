#!/usr/bin/env node
/**
 * Migra documentos de la colección legacy `usuarios` a:
 * - `admins`           cuando role/rol == "admin"
 * - `usuarios_choferes` en caso contrario
 *
 * Uso:
 *   npm i -D firebase-admin
 *   set GOOGLE_APPLICATION_CREDENTIALS=C:\ruta\serviceAccount.json
 *   node scripts/migrate-usuarios.mjs          # dry-run
 *   node scripts/migrate-usuarios.mjs --apply  # copia y elimina de usuarios
 *
 * Seguro:
 * - No borra nada en dry-run.
 * - Copia primero, luego elimina solo si --apply.
 * - No modifica documentos que ya existan en destino (los omite).
 */
import admin from 'firebase-admin';

const APPLY = process.argv.includes('--apply');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
}

const db = admin.firestore();

const main = async () => {
  const snap = await db.collection('usuarios').get();
  console.log(`Encontrados ${snap.size} documentos en usuarios. Modo: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);

  let movedAdmins = 0;
  let movedChoferes = 0;
  let skipped = 0;

  for (const docSnap of snap.docs) {
    const data = docSnap.data() || {};
    const role = String(data.role || data.rol || '').trim().toLowerCase();
    const isAdmin = role === 'admin';
    const targetCollection = isAdmin ? 'admins' : 'usuarios_choferes';
    const targetRef = db.collection(targetCollection).doc(docSnap.id);

    const existing = await targetRef.get();
    if (existing.exists) {
      console.log(`SKIP ${docSnap.id} -> ${targetCollection} (ya existe)`);
      skipped++;
      continue;
    }

    const payload = {
      ...data,
      uid: data.uid || docSnap.id,
      role: isAdmin ? 'admin' : (data.role || 'chofer'),
      migratedFrom: 'usuarios',
      migratedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    console.log(`${APPLY ? 'MOVE' : 'WOULD MOVE'} ${docSnap.id} -> ${targetCollection}`);
    if (APPLY) {
      await targetRef.set(payload, { merge: false });
      await db.collection('usuarios').doc(docSnap.id).delete();
    }

    if (isAdmin) movedAdmins++; else movedChoferes++;
  }

  console.log('---');
  console.log(`Admins ${APPLY ? 'movidos' : 'por mover'}: ${movedAdmins}`);
  console.log(`Choferes ${APPLY ? 'movidos' : 'por mover'}: ${movedChoferes}`);
  console.log(`Omitidos (ya existían): ${skipped}`);
  if (!APPLY) console.log('Ejecuta con --apply para realizar la migración.');
};

main().catch((e) => {
  console.error('Error en migración:', e);
  process.exit(1);
});
