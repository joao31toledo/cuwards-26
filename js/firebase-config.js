import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCItYQRFRuK1JMBi4YxLiHk8xJHxeTgApU",
  authDomain: "cuwards-26.firebaseapp.com",
  projectId: "cuwards-26",
  storageBucket: "cuwards-26.firebasestorage.app",
  messagingSenderId: "212385899842",
  appId: "1:212385899842:web:4dbc64664d3f2e1f2fd4db",
  measurementId: "G-HPNCZZJ5PB"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);