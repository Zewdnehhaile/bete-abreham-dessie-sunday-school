import { getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyCFg1Ev2wYTldn1QjsZXjiMJfi5gzB1_cA',
  authDomain: 'bete-abreham-dessie.firebaseapp.com',
  projectId: 'bete-abreham-dessie',
  storageBucket: 'bete-abreham-dessie.firebasestorage.app',
  messagingSenderId: '606539100485',
  appId: '1:606539100485:web:be3dd902dd718c67dc8e2c',
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const clientDb = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
