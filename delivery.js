
import {
  auth,
  db,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
  getDoc,
  serverTimestamp
} from "./common.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let assignedOrders = [];

const escapeHTML = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

const money = (value) =>
  "₹" + Number(value || 0).toFixed(2);

function showMessage(text, error = false) {
  const element = $("authMsg");
  if (!element) return;

  element.textContent = text;
  element.style.color = error ? "#c62828" : "#087832";
}

function requirePartner() {
  if (!currentUser) {
    throw new Error("ദയവായി Login ചെയ്യുക.");
  }
}

async function checkPartnerApproval(user) {
  if (!user.email) {
    throw new Error("ഈ അക്കൗണ്ടിൽ Registered Email ഇല്ല.");
  }

  const email = user.email.toLowerCase();
  const partnerRef = doc(db, "partners", email);
  const partnerSnapshot = await getDoc(partnerRef);

  if (!partnerSnapshot.exists()) {
    throw new Error("Admin ഇതുവരെ നിങ്ങളുടെ അക്കൗണ്ട് Approve ചെയ്തിട്ടില്ല.");
  }

  const partner = partnerSnapshot.data();

  if (partner.approved !== true) {
    throw new Error("നിങ്ങളുടെ Delivery Partner Account Approved അല്ല.");
  }

  return partner;
}

async function loadAssignedOrders() {
  requirePartner();

  const container = $("assignedOrders");

  if (container) {
    container.innerHTML =
      "<p class='muted'>Assigned Orders പരിശോധിക്കുന്നു...</p>";
  }

  const ordersQuery = query(
    collection(db, "orders"),
    where("partnerUid", "==", currentUser.uid)
  );

  const snapshot = await getDocs(ordersQuery);

  assignedOrders = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  assignedOrders.sort((a, b) => {
    const first = a.createdAt?.seconds || 0;
    const second = b.createdAt?.seconds || 0;
    return second - first;
  });

  renderOrders();
}

function getOrderDate(order) {
  if (order.createdAt?.toDate) {
    return order.createdAt.toDate().toLocaleString("en-IN");
  }

  if (order.createdAt?.seconds) {
    return new Date(
      order.createdAt.seconds * 1000
    ).toLocaleString("en-IN");
  }

  return "Time unavailable";
}

function renderOrders() {
  const container = $("assignedOrders");
  if (!container) return;

  if (!assignedOrders.length) {
    container.innerHTML = `
      <div class="item-card">
        <h3>📦 No Assigned Orders</h3>
        <p class="muted">
          ഇപ്പോൾ നിങ്ങൾക്ക് പുതിയ Orders ലഭിച്ചിട്ടില്ല.
        </p>
      </div>
    `;
    return;
  }

  container.innerHTML = assignedOrders.map((order) => {
    const items = Array.isArray(order.items) ? order.items : [];

    const status = order.status || "placed";

    const canPrepare = ["confirmed", "preparing"].includes(status);
    const canDispatch = status === "preparing";
    const canDeliver = status === "out_for_delivery";

    return `
      <div class="item-card">

        <h3>
          📦 Order ${escapeHTML(order.orderCode || order.id)}
        </h3>

        <p>
          <strong>Order Date:</strong>
          ${escapeHTML(getOrderDate(order))}
        </p>

        <p>
          <strong>Order Status:</strong>
          ${escapeHTML(status.replaceAll("_", " ").toUpperCase())}
        </p>

        <hr>

        <h3>🛒 Products</h3>

        ${items.map((item) => `
          <p>
            ${escapeHTML(item.name || item.productName || "Product")}
            × ${escapeHTML(item.quantity ?? item.qty ?? 1)}
          </p>
        `).join("")}

        <hr>

        <h3>📍 Delivery Information</h3>

        <p>
          <strong>Customer:</strong>
          ${escapeHTML(order.customerName || order.name || "Customer")}
        </p>

        <p>
          <strong>Delivery Address:</strong><br>
          ${escapeHTML(order.address || order.deliveryAddress || "Address unavailable")}
        </p>

        <p>
          <strong>Order Amount:</strong>
          ${money(order.total)}
        </p>

        <p class="muted">
          Customer phone number privacy കാരണങ്ങളാൽ ഇവിടെ കാണിക്കുന്നില്ല.
        </p>

        ${
          order.latitude != null && order.longitude != null
            ? `
              <a target="_blank" rel="noopener"
                href="https://www.google.com/maps?q=${encodeURIComponent(order.latitude)},${encodeURIComponent(order.longitude)}">
                📍 Open Customer Location
              </a>
            `
            : ""
        }

        <hr>

        <h3>🚚 Delivery Status</h3>

        ${
          canPrepare
            ? `
              <button type="button"
                data-status="${escapeHTML(order.id)}"
                data-next="preparing">
                Start Preparing
              </button>
            `
            : ""
        }

        ${
          canDispatch
            ? `
              <button type="button"
                data-status="${escapeHTML(order.id)}"
                data-next="out_for_delivery">
                Start Delivery
              </button>
            `
            : ""
        }

        ${
          canDeliver
            ? `
              <p class="muted">
                Customer Delivery OTP Verification പൂർത്തിയാക്കിയശേഷം
                മാത്രമേ Delivered ആക്കാൻ കഴിയൂ.
              </p>
              <button type="button" disabled>
                Delivered – OTP Verification Required
              </button>
            `
            : ""
        }

        ${
          status === "delivered"
            ? "<p class='muted'>✅ Delivered</p>"
            : ""
        }

        ${
          status === "cancelled"
            ? "<p class='muted'>❌ Order Cancelled</p>"
            : ""
        }

      </div>
    `;
  }).join("");
}

async function updateOrderStatus(orderId, nextStatus) {
  try {
    requirePartner();

    const order = assignedOrders.find(
      (item) => item.id === orderId
    );

    if (!order) {
      throw new Error("Order കണ്ടെത്താനായില്ല.");
    }

    const allowedTransitions = {
      confirmed: ["preparing"],
      preparing: ["preparing", "out_for_delivery"],
      out_for_delivery: []
    };

    if (!allowedTransitions[order.status]?.includes(nextStatus)) {
      throw new Error("ഈ Order Status മാറ്റാൻ അനുവാദമില്ല.");
    }

    if (nextStatus === "out_for_delivery") {
      const accepted = confirm(
        "ഈ Order Delivery-ക്കായി പുറപ്പെടുകയാണോ?"
      );

      if (!accepted) return;
    }

    await updateDoc(doc(db, "orders", orderId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });

    showMessage("Order Status വിജയകരമായി Update ചെയ്തു.");

    await loadAssignedOrders();

  } catch (error) {
    showMessage(error.message || "Order Update പരാജയപ്പെട്ടു.", true);
  }
}

function bindEvents() {
  $("signin")?.addEventListener("click", async () => {
    try {
      const email = $("email")?.value.trim();
      const password = $("password")?.value;

      if (!email || !password) {
        throw new Error("Email, Password നൽകുക.");
      }

      showMessage("Login പരിശോധിക്കുന്നു...");

      await signInWithEmailAndPassword(auth, email, password);

    } catch (error) {
      showMessage(error.message || "Login പരാജയപ്പെട്ടു.", true);
    }
  });

  $("signout")?.addEventListener("click", async () => {
    try {
      await signOut(auth);
      showMessage("Successfully Signed Out.");
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  $("assignedOrders")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-status]");

    if (!button) return;

    updateOrderStatus(
      button.dataset.status,
      button.dataset.next
    );
  });
}

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  const loginButton = $("signin");
  const loginSection = loginButton?.closest("section");
  const deliveryArea = $("deliveryArea");

  if (!user) {
    if (loginSection) loginSection.hidden = false;
    if (deliveryArea) deliveryArea.hidden = true;

    assignedOrders = [];
    showMessage("Delivery Partner Login ചെയ്യുക.");
    return;
  }

  try {
    showMessage("Delivery Partner Approval പരിശോധിക്കുന്നു...");

    await checkPartnerApproval(user);

    if (loginSection) loginSection.hidden = true;
    if (deliveryArea) deliveryArea.hidden = false;

    await loadAssignedOrders();

    showMessage("Welcome to ABI Express Delivery.");

  } catch (error) {
    await signOut(auth);

    if (loginSection) loginSection.hidden = false;
    if (deliveryArea) deliveryArea.hidden = true;

    showMessage(error.message, true);
  }
});

bindEvents();
