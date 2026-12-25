
import {
  auth,
  db,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "./common.js";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const DELIVERY_WORKER_URL =
  "https://yellow-hat-1f0d.abiexpressfreshdelivery.workers.dev";

const loginBox = document.getElementById("deliveryLogin");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const signinButton = document.getElementById("signin");
const signoutButton = document.getElementById("signout");
const authMsg = document.getElementById("authMsg");
const deliveryArea = document.getElementById("deliveryArea");
const assignedOrders = document.getElementById("assignedOrders");
const refreshButton = document.getElementById("refreshOrders");

let currentPartner = null;
let selectedCategory = null;
let cachedOrders = [];

const ORDER_GROUPS = [
  {
    id: "pending",
    title: "📦 Pending Orders",
    statuses: ["placed", "confirmed", "preparing", "picked_up", "out_for_delivery"],
    color: "#e8f1ff",
    textColor: "#174b91"
  },
  {
    id: "completed",
    title: "✅ Completed Orders",
    statuses: ["delivered"],
    color: "#e7f6eb",
    textColor: "#176b32"
  },
  {
    id: "cancelled",
    title: "❌ Cancelled Orders",
    statuses: ["cancelled"],
    color: "#fff0f0",
    textColor: "#a51d1d"
  },
  {
    id: "returned",
    title: "↩️ Returned Orders",
    statuses: ["returned"],
    color: "#f2ecff",
    textColor: "#6034a0"
  }
];

function showMessage(message, isError = false) {
  if (!authMsg) return;
  authMsg.textContent = message;
  authMsg.style.color = isError ? "#c62828" : "#16803c";
}

function showLogin() {
  if (loginBox) {
    loginBox.hidden = false;
    loginBox.style.display = "block";
  }
  if (deliveryArea) {
    deliveryArea.hidden = true;
    deliveryArea.style.display = "none";
  }
}

function showDashboard() {
  if (loginBox) {
    loginBox.hidden = true;
    loginBox.style.display = "none";
  }
  if (deliveryArea) {
    deliveryArea.hidden = false;
    deliveryArea.style.display = "block";
  }
}

function formatDate(value) {
  if (!value) return "ലഭ്യമല്ല";

  const date = value.toDate
    ? value.toDate()
    : new Date(value);

  if (Number.isNaN(date.getTime())) return "ലഭ്യമല്ല";

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function addDetail(card, label, value) {
  const p = document.createElement("p");
  p.style.cssText = "margin:8px 0;line-height:1.5;";
  p.textContent = label + ": " + (value || "ലഭ്യമല്ല");
  card.appendChild(p);
}

async function verifyPartner(user) {
  if (!user || !user.email) {
    throw new Error("Login email ലഭ്യമല്ല.");
  }

  const email = user.email.trim().toLowerCase();
  const partnerRef = doc(db, "partners", email);
  const partnerSnap = await getDoc(partnerRef);

  if (!partnerSnap.exists()) {
    throw new Error("Admin നിങ്ങളെ Delivery Partner ആയി ചേർത്തിട്ടില്ല.");
  }

  const partner = partnerSnap.data();

  if (partner.approved !== true) {
    throw new Error("Admin നിങ്ങളുടെ അക്കൗണ്ട് ഇതുവരെ Approve ചെയ്തിട്ടില്ല.");
  }

  if (partner.disabled === true) {
    throw new Error("നിങ്ങളുടെ Delivery Partner അക്കൗണ്ട് Disable ചെയ്തിരിക്കുന്നു.");
  }

  if (partner.uid && partner.uid !== user.uid) {
    throw new Error("ഈ Email മറ്റൊരു Firebase അക്കൗണ്ടുമായി ബന്ധിപ്പിച്ചിരിക്കുന്നു.");
  }

  if (!partner.uid) {
    await updateDoc(partnerRef, {
      uid: user.uid,
      uidLinkedAt: serverTimestamp()
    });
  }

  currentPartner = {
    uid: user.uid,
    email,
    name: partner.name || "Delivery Partner"
  };
}

function createOrderCard(orderDoc, order) {
  const card = document.createElement("div");

  card.style.cssText =
    "background:#fff;padding:16px;margin:12px 0;border-radius:12px;border:1px solid #ddd;box-shadow:0 2px 5px rgba(0,0,0,.04);";

  const heading = document.createElement("h3");
  heading.textContent = "Order: " + orderDoc.id;
  heading.style.cssText = "font-size:16px;overflow-wrap:anywhere;";
  card.appendChild(heading);

  addDetail(card, "Customer", order.customerName || order.name);
  addDetail(card, "Phone", order.phone || order.customerPhone);
  addDetail(card, "Address", order.address);
  addDetail(card, "PIN Code", order.pincode);
  addDetail(card, "Payment", order.payment);
  addDetail(
    card,
    "Total",
    order.total != null ? "₹" + Number(order.total).toFixed(2) : null
  );
  addDetail(card, "Booking Date", formatDate(order.createdAt));
  addDetail(card, "Status", order.status || "placed");

  const statusDates = [
    ["Confirmed Date", order.confirmedAt],
    ["Preparing Date", order.preparingAt],
    ["Out for Delivery Date", order.outForDeliveryAt],
    ["Completed Date", order.completedAt],
    ["Cancelled Date", order.cancelledAt],
    ["Returned Date", order.returnedAt]
  ];

  statusDates.forEach(([label, value]) => {
    if (value) addDetail(card, label, formatDate(value));
  });

  if (order.cancelledReason) {
    addDetail(card, "Cancellation Reason", order.cancelledReason);
  }

  if (order.returnReason) {
    addDetail(card, "Return Reason", order.returnReason);
  }

  const currentStatus = order.status || "placed";

  if (currentStatus === "placed") {
    addStatusButton(card, orderDoc.id, "placed", "confirmed", "Accept Order");
  }

  if (currentStatus === "confirmed") {
    addStatusButton(card, orderDoc.id, "confirmed", "preparing", "Start Preparing");
  }

  if (currentStatus === "preparing") {
    addStatusButton(card, orderDoc.id, "preparing", "picked_up", "📦 Picked Up");
  }

  if (currentStatus === "picked_up") {
    addStatusButton(card, orderDoc.id, "picked_up", "out_for_delivery", "🏍️ Start Route");
  }

  if (currentStatus === "out_for_delivery") {
    addOtpVerification(card, orderDoc.id);
  }

  if (currentStatus === "delivered") {
    addDetail(card, "Delivery Result", "Completed Delivery");
  }

  if (currentStatus === "cancelled") {
    addDetail(card, "Delivery Result", "Cancelled Delivery");
  }

  if (currentStatus === "returned") {
    addDetail(card, "Delivery Result", "Returned Delivery");
  }

  return card;
}

function addOtpVerification(card, orderId) {
  const note = document.createElement("p");
  note.textContent =
    "Customer-ൽ നിന്ന് 4 അക്ക Delivery OTP വാങ്ങി നൽകുക.";
  note.style.cssText = "color:#b45309;font-weight:bold;";

  const label = document.createElement("label");
  label.textContent = "4-Digit Delivery OTP";
  label.style.cssText = "display:block;margin-top:12px;font-weight:bold;";

  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "numeric";
  input.maxLength = 4;
  input.placeholder = "Enter 4-digit code";
  input.autocomplete = "one-time-code";
  input.style.cssText =
    "display:block;width:100%;box-sizing:border-box;padding:12px;margin:8px 0;border:1px solid #aaa;border-radius:8px;font-size:18px;letter-spacing:5px;";

  input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "").slice(0, 4);
  });

  const verifyButton = document.createElement("button");
  verifyButton.textContent = "Verify OTP & Complete Delivery";
  verifyButton.style.cssText =
    "background:#16803c;color:white;border:0;padding:12px 16px;border-radius:8px;margin-top:8px;font-weight:bold;width:100%;";

  const feedback = document.createElement("p");
  feedback.style.fontWeight = "bold";

  verifyButton.addEventListener("click", async () => {
    const code = input.value.trim();

    if (!/^\d{4}$/.test(code)) {
      feedback.textContent = "ദയവായി 4 അക്ക OTP നൽകുക.";
      feedback.style.color = "#c62828";
      return;
    }

    if (!auth.currentUser) {
      feedback.textContent = "Login കാലാവധി കഴിഞ്ഞു. വീണ്ടും Login ചെയ്യുക.";
      feedback.style.color = "#c62828";
      return;
    }

    verifyButton.disabled = true;
    input.disabled = true;
    verifyButton.textContent = "OTP പരിശോധിക്കുന്നു...";
    feedback.textContent = "";

    try {
      const idToken = await auth.currentUser.getIdToken();

      const response = await fetch(
        DELIVERY_WORKER_URL + "/verify-delivery-code",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + idToken
          },
          body: JSON.stringify({ orderId, code })
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "OTP പരിശോധിക്കാൻ കഴിഞ്ഞില്ല.");
      }

      feedback.textContent = "വിജയിച്ചു! Order Delivered ആയി.";
      feedback.style.color = "#16803c";
      verifyButton.textContent = "Delivered Successfully";

      await loadAssignedOrders();
    } catch (error) {
      console.error(error);
      feedback.textContent = error.message || "OTP Verification പരാജയപ്പെട്ടു.";
      feedback.style.color = "#c62828";
      verifyButton.disabled = false;
      input.disabled = false;
      verifyButton.textContent = "Verify OTP & Complete Delivery";
    }
  });

  card.append(note, label, input, verifyButton, feedback);
}

function renderCategoryMenu() {
  if (!assignedOrders) return;

  assignedOrders.innerHTML = "";

  const heading = document.createElement("h2");
  heading.textContent = "My Assigned Orders";
  heading.style.cssText = "margin:12px 0 18px;";
  assignedOrders.appendChild(heading);

  ORDER_GROUPS.forEach((group) => {
    const count = cachedOrders.filter(({ order }) =>
      group.statuses.includes(order.status || "placed")
    ).length;

    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText =
      "display:flex;justify-content:space-between;align-items:center;width:100%;box-sizing:border-box;padding:19px 16px;margin:12px 0;border:1px solid #ddd;border-radius:13px;background:" +
      group.color +
      ";color:" +
      group.textColor +
      ";font-size:17px;font-weight:bold;text-align:left;cursor:pointer;";

    const title = document.createElement("span");
    title.textContent = group.title;

    const countBadge = document.createElement("span");
    countBadge.textContent = String(count);
    countBadge.style.cssText =
      "min-width:32px;height:32px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:50%;font-size:16px;";

    button.append(title, countBadge);

    button.addEventListener("click", () => {
      selectedCategory = group.id;
      renderSelectedCategory();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    assignedOrders.appendChild(button);
  });
}

function renderSelectedCategory() {
  if (!assignedOrders) return;

  const group = ORDER_GROUPS.find(
    (item) => item.id === selectedCategory
  );

  if (!group) {
    renderCategoryMenu();
    return;
  }

  assignedOrders.innerHTML = "";

  const backButton = document.createElement("button");
  backButton.type = "button";
  backButton.textContent = "← Back to Orders";
  backButton.style.cssText =
    "background:#374151;color:white;border:0;padding:12px 17px;border-radius:8px;font-weight:bold;margin:8px 0 16px;";

  backButton.addEventListener("click", () => {
    selectedCategory = null;
    renderCategoryMenu();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  assignedOrders.appendChild(backButton);

  const matching = cachedOrders.filter(({ order }) =>
    group.statuses.includes(order.status || "placed")
  );

  const heading = document.createElement("h2");
  heading.textContent = group.title + " (" + matching.length + ")";
  heading.style.cssText =
    "padding:14px;background:" + group.color +
    ";color:" + group.textColor +
    ";border-radius:10px;margin:0 0 14px;";

  assignedOrders.appendChild(heading);

  if (matching.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "ഈ വിഭാഗത്തിൽ ഓർഡറുകളില്ല.";
    empty.style.cssText =
      "background:#f5f5f5;padding:20px;border-radius:10px;text-align:center;color:#666;";
    assignedOrders.appendChild(empty);
    return;
  }

  matching.forEach(({ orderDoc, order }) => {
    assignedOrders.appendChild(createOrderCard(orderDoc, order));
  });
}

let liveLocationWatch = null;
let liveLocationOrder = null;
let liveLocationLastWrite = 0;

function syncLiveLocation() {
  const active = cachedOrders.find(({order}) =>
    order.partnerUid === currentPartner?.uid &&
    ["picked_up","out_for_delivery"].includes(order.status)
  );
  if (!active) {
    if (liveLocationWatch !== null && navigator.geolocation) navigator.geolocation.clearWatch(liveLocationWatch);
    liveLocationWatch = null;
    liveLocationOrder = null;
    return;
  }
  if (!navigator.geolocation || liveLocationOrder === active.orderDoc.id) return;
  if (liveLocationWatch !== null) navigator.geolocation.clearWatch(liveLocationWatch);
  liveLocationOrder = active.orderDoc.id;
  liveLocationWatch = navigator.geolocation.watchPosition(async position => {
    if (Date.now() - liveLocationLastWrite < 12000) return;
    liveLocationLastWrite = Date.now();
    try {
      await updateDoc(doc(db, "orders", active.orderDoc.id), {
        partnerLatitude: position.coords.latitude,
        partnerLongitude: position.coords.longitude,
        partnerLocationUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.warn("Live location update failed:", error);
    }
  }, error => {
    console.warn("Location permission or GPS error:", error.message);
  }, {enableHighAccuracy:true, maximumAge:8000, timeout:15000});
}

async function loadAssignedOrders() {
  if (!currentPartner || !assignedOrders) return;

  assignedOrders.textContent = "ഓർഡറുകൾ പരിശോധിക്കുന്നു...";

  try {
    const ordersQuery = query(
      collection(db, "orders"),
      where("partnerUid", "==", currentPartner.uid)
    );

    const snapshot = await getDocs(ordersQuery);

    cachedOrders = [];

    snapshot.forEach((orderDoc) => {
      cachedOrders.push({
        orderDoc,
        order: orderDoc.data()
      });
    });

    cachedOrders.sort((a, b) => {
      const aTime = a.order.createdAt?.toMillis?.() || 0;
      const bTime = b.order.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });

    syncLiveLocation();
    if (selectedCategory) {
      renderSelectedCategory();
    } else {
      renderCategoryMenu();
    }
  } catch (error) {
    console.error(error);
    assignedOrders.textContent =
      "ഓർഡറുകൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല: " + error.message;
  }
}

function addStatusButton(card, orderId, expectedStatus, newStatus, buttonText) {
  const button = document.createElement("button");
  button.textContent = buttonText;
  button.style.cssText =
    "background:#1769e0;color:white;border:0;padding:12px 18px;border-radius:8px;margin-top:8px;font-weight:bold;width:100%;";

  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Updating...";

    try {
      const orderRef = doc(db, "orders", orderId);
      const orderSnap = await getDoc(orderRef);

      if (!orderSnap.exists()) {
        throw new Error("Order കണ്ടെത്താനായില്ല.");
      }

      const latestOrder = orderSnap.data();

      if (latestOrder.partnerUid !== currentPartner.uid) {
        throw new Error("ഈ Order നിങ്ങൾക്ക് Assign ചെയ്തിട്ടില്ല.");
      }

      if (latestOrder.status !== expectedStatus) {
        throw new Error("Order Status മാറിയിട്ടുണ്ട്. Refresh ചെയ്ത് വീണ്ടും നോക്കുക.");
      }

      const updateData = {
        status: newStatus,
        updatedAt: serverTimestamp()
      };

      if (newStatus === "confirmed") {
        updateData.confirmedAt = serverTimestamp();
      } else if (newStatus === "preparing") {
        updateData.preparingAt = serverTimestamp();
      } else if (newStatus === "out_for_delivery") {
        updateData.outForDeliveryAt = serverTimestamp();
      }

      await updateDoc(orderRef, updateData);
      await loadAssignedOrders();
    } catch (error) {
      console.error(error);
      alert("Status മാറ്റാൻ കഴിഞ്ഞില്ല: " + error.message);
      button.disabled = false;
      button.textContent = buttonText;
    }
  });

  card.appendChild(button);
}

if (signinButton) {
  signinButton.addEventListener("click", async () => {
    const email = emailInput?.value.trim();
    const password = passwordInput?.value;

    if (!email || !password) {
      showMessage("Email, Password എന്നിവ നൽകുക.", true);
      return;
    }

    signinButton.disabled = true;
    showMessage("Login പരിശോധിക്കുന്നു...");

    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      console.error(error);
      showMessage("Login പരാജയപ്പെട്ടു: " + error.message, true);
    } finally {
      signinButton.disabled = false;
    }
  });
}

if (signoutButton) {
  signoutButton.addEventListener("click", async () => {
    try {
      await signOut(auth);
      currentPartner = null;
      selectedCategory = null;
      cachedOrders = [];
      showLogin();
      showMessage("Logout ചെയ്തു.");
    } catch (error) {
      showMessage("Logout ചെയ്യാൻ കഴിഞ്ഞില്ല: " + error.message, true);
    }
  });
}

if (refreshButton) {
  refreshButton.addEventListener("click", loadAssignedOrders);
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentPartner = null;
    selectedCategory = null;
    cachedOrders = [];
    showLogin();
    return;
  }

  try {
    showMessage("Delivery Partner അക്കൗണ്ട് പരിശോധിക്കുന്നു...");
    await verifyPartner(user);
    showDashboard();
    showMessage("Login വിജയിച്ചു. സ്വാഗതം!");
    await loadAssignedOrders();
  } catch (error) {
    console.error(error);
    currentPartner = null;
    showLogin();
    showMessage(error.message, true);
    await signOut(auth);
  }
});

showLogin();
