import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBbBVLKRPE8kQYGSFr24bU9TAp2Gdfy3cA",
  authDomain: "life-hub-ec196.firebaseapp.com",
  projectId: "life-hub-ec196",
  storageBucket: "life-hub-ec196.firebasestorage.app",
  messagingSenderId: "203823997538",
  appId: "1:203823997538:web:4e82f018f0dc6f34aca73b"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);