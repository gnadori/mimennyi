// Cseréld le az alábbi értékeket a saját Firebase projekted adataira.
// Részletes, lépésről lépésre útmutató: FIREBASE_SETUP.md

export const firebaseConfig = {
  apiKey: 'AIzaSyDYw8dTe3Fu3EgJyzGcbjSEKePHxxRDKoU',
  authDomain: 'mimennyi-81600.firebaseapp.com',
  databaseURL: 'https://mimennyi-81600-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'mimennyi-81600',
  storageBucket: 'mimennyi-81600.firebasestorage.app',
  messagingSenderId: '713796112686',
  appId: '1:713796112686:web:ef3739f3965fc6dcd8eabf'
};

export function isFirebaseConfigured() {
  const { apiKey, databaseURL, projectId } = firebaseConfig;
  if (!apiKey || !databaseURL || !projectId) return false;
  if (apiKey.startsWith('YOUR_') || projectId.startsWith('YOUR_')) return false;
  if (databaseURL.includes('YOUR_PROJECT_ID')) return false;
  return databaseURL.startsWith('https://');
}
