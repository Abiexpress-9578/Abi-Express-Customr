
import { auth, db, storage } from "./firebase.js";
import { OWNER_UID } from "./firebase-config.js";

import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  linkWithPhoneNumber
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  query,
  where,
  orderBy,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  setDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js";

export {
  auth,
  db,
  storage,
  OWNER_UID,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  linkWithPhoneNumber,
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  query,
  where,
  orderBy,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  setDoc,
  onSnapshot,
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject
};

export const money = (n) =>
  "₹" + Number(n || 0).toFixed(2);

export const el = (id) =>
  document.getElementById(id);

export const msg = (id, text, bad = false) => {
  const element = el(id);

  if (element) {
    element.textContent = text;
    element.className = "message " + (bad ? "error" : "");
  }
};

export const statusLabel = (status) => {
  const labels = {
    placed: "Pending Delivery",
    confirmed: "Confirmed",
    preparing: "Preparing",
    out_for_delivery: "Out for Delivery",
    delivered: "Completed Delivery",
    cancelled: "Cancelled Delivery",
    returned: "Returned Delivery"
  };

  return labels[status] || status || "Unknown";
};
