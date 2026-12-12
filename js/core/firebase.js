// js/core/firebase.js: Firebase 앱 및 Realtime Database 초기화
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";

const firebaseConfig = {
    apiKey: "AIzaSyByknkkbD5gyD3Qs8bAmT-opQw0PJ9hgfo",
    authDomain: "sulgame-23227.firebaseapp.com",
    databaseURL: "https://sulgame-23227-default-rtdb.firebaseio.com",
    projectId: "sulgame-23227",
    storageBucket: "sulgame-23227.firebasestorage.app",
    messagingSenderId: "896035252306",
    appId: "1:896035252306:web:b20d0a97ed293b3475578b"
};

const app = initializeApp(firebaseConfig);

export const db = getDatabase(app);