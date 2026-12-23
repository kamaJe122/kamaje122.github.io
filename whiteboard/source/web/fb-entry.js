export { initializeApp } from 'firebase/app';
export { getAuth, GoogleAuthProvider, signInWithPopup, reauthenticateWithPopup, signInWithCredential, onAuthStateChanged, signOut, connectAuthEmulator } from 'firebase/auth';
export { getFirestore, collection, doc, onSnapshot, setDoc, deleteDoc, getDoc, Bytes, connectFirestoreEmulator } from 'firebase/firestore';
