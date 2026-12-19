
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

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function money(value) {
  return "₹" + Number(value || 0).toFixed(2);
}

function showMessage(id, message, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.className = "message" + (isError ? " error" : "");
}

function getCustomerPhone(order) {
  return order.phone ||
    order.customerPhone ||
    order.mobile ||
    order.phoneNumber ||
    "Phone number not available in this order";
}

function getOrderItems(order) {
  if (!Array.isArray(order.items)) return [];

  return order.items.map((item) => {
    const name = item.name || item.productName || "Product";
    const quantity = item.quantity ?? item.qty ?? 1;
    const price = item.price ?? item.unitPrice ?? 0;

    return `
      <li>
        ${safe(name)} × ${safe(quantity)}
        — ${money(price * Number(quantity || 1))}
      </li>
    `;
  }).join("");
}

function getStatusText(status) {
  const labels = {
    placed: "Order received",
    confirmed: "Confirmed",
    preparing: "Preparing",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    cancelled: "Cancelled"
  };

  return labels[status] || status || "Unknown";
}

/* =====================================
   DELIVERY STAFF APPROVAL & SECURITY
===================================== */

async function checkPartnerApproval(user) {
  const email = (user.email || "").trim().toLowerCase();

  if (!email) {
    throw new Error("ഈ അക്കൗണ്ടിൽ Email ലഭ്യമല്ല.");
  }

  const partnerRef = doc(db, "partners", email);
  const partnerSnap = await getDoc(partnerRef);

  if (!partnerSnap.exists()) {
    throw new Error("Admin നിങ്ങളുടെ Staff വിവരങ്ങൾ ചേർത്തിട്ടില്ല.");
  }

  const partner = partnerSnap.data();

  if (partner.approved !== true) {
    throw new Error("Admin ഇതുവരെ നിങ്ങളുടെ അക്കൗണ്ട് Approve ചെയ്തിട്ടില്ല.");
  }

  if (partner.disabled === true) {
    throw new Error("Admin നിങ്ങളുടെ Delivery Staff അക്കൗണ്ട് Disable ചെയ്തിട്ടുണ്ട്.");
  }

  return partner;
}

/* =====================================
   LOAD ASSIGNED ORDERS
===================================== */

async function loadAssignedOrders() {
  if (!currentUser) return;

  const container = $("assignedOrders");

  if (container) {
    container.textContent = "Loading assigned orders...";
  }

  try {
    // Check approval again before loading orders.
    await checkPartnerApproval(currentUser);

    const ordersQuery = query(
      collection(db, "orders"),
      where("partnerUid", "==", currentUser.uid)
    );

    const snapshot = await getDocs(ordersQuery);

    assignedOrders = snapshot.docs.map((orderDoc) => ({
      id: orderDoc.id,
      ...orderDoc.data()
    }));

    renderOrders();

  } catch (error) {
    console.error("Assigned orders error:", error);

    if (container) {
      container.textContent =
        error.message || "Could not load assigned orders.";
    }
  }
}

/* =====================================
   DISPLAY ORDERS
===================================== */

function renderOrders() {
  const container = $("assignedOrders");
  if (!container) return;

  if (assignedOrders.length === 0) {
    container.innerHTML = `
      <div class="delivery-card empty-orders">
        <h3>No Assigned Orders</h3>
        <p>Admin നിങ്ങൾക്ക് Order Assign ചെയ്യുമ്പോൾ ഇവിടെ കാണാം.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = assignedOrders.map((order) => {
    const phone = getCustomerPhone(order);
    const address =
      order.address ||
      order.deliveryAddress ||
      "Address not available";

    const customer =
      order.customerName ||
      order.name ||
      "Customer";

    const pincode = order.pincode || order.pinCode || "";

    const payment =
      order.payment ||
      order.paymentMethod ||
      "Not specified";

    const status = order.status || "placed";

    const mapLink = (
      order.latitude != null &&
      order.longitude != null
    )
      ? `https://www.google.com/maps?q=${encodeURIComponent(order.latitude)},${encodeURIComponent(order.longitude)}`
      : (
          order.locationUrl ||
          order.mapUrl ||
          ""
        );

    const itemsHTML = getOrderItems(order);

    let nextAction = "";

    if (status === "confirmed") {
      nextAction = `
        <button class="delivery-button"
          data-order="${safe(order.id)}"
          data-next="preparing">
          Start Preparing
        </button>
      `;
    } else if (status === "preparing") {
      nextAction = `
        <button class="delivery-button"
          data-order="${safe(order.id)}"
          data-next="out_for_delivery">
          Start Delivery
        </button>
      `;
    } else if (status === "out_for_delivery") {
      nextAction = `
        <p class="delivery-note">
          Delivery OTP verification പൂർത്തിയാക്കിയ ശേഷമേ
          Delivered status മാറ്റാൻ കഴിയൂ.
        </p>
      `;
    }

    return `
      <article class="order-card">
        <h3>Order #${safe(order.orderCode || order.id)}</h3>

        <p><strong>Customer:</strong> ${safe(customer)}</p>

        <p>
          <strong>Customer Phone:</strong><br>
          ${
            phone === "Phone number not available in this order"
              ? safe(phone)
              : `<a href="tel:${safe(phone)}">${safe(phone)}</a>`
          }
        </p>

        <p><strong>Delivery Address:</strong><br>
          ${safe(address)}
        </p>

        <p><strong>PIN Code:</strong>
          ${safe(pincode || "Not available")}
        </p>

        <p><strong>Items:</strong></p>
        <ul>${itemsHTML || "<li>Item details not available</li>"}</ul>

        <p><strong>Total:</strong>
          ${money(order.total ?? order.totalAmount)}
        </p>

        <p><strong>Payment:</strong> ${safe(payment)}</p>

        <p><strong>Status:</strong>
          ${safe(getStatusText(status))}
        </p>

        ${
          mapLink
            ? `<p><a href="${safe(mapLink)}" target="_blank" rel="noopener">Open Customer Location in Maps</a></p>`
            : `<p class="small-note">Customer map location is not available for this order.</p>`
        }

        ${nextAction}
      </article>
    `;
  }).join("");

  container.querySelectorAll("[data-order][data-next]").forEach((button) => {
    button.addEventListener("click", () => {
      updateOrderStatus(
        button.dataset.order,
        button.dataset.next,
        button
      );
    });
  });
}

/* =====================================
   UPDATE ORDER STATUS
===================================== */

async function updateOrderStatus(orderId, nextStatus, button) {
  if (!currentUser) return;

  const allowed = {
    confirmed: "preparing",
    preparing: "out_for_delivery"
  };

  const order = assignedOrders.find(
    (item) => item.id === orderId
  );

  if (!order || allowed[order.status] !== nextStatus) {
    alert("This status change is not allowed.");
    return;
  }

  if (button) button.disabled = true;

  try {
    // Verify that the staff account is still approved and enabled.
    await checkPartnerApproval(currentUser);

    await updateDoc(doc(db, "orders", orderId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });

    showMessage("authMsg", "Order status updated successfully.");

    await loadAssignedOrders();

  } catch (error) {
    console.error("Status update error:", error);

    alert(error.message || "Could not update order status.");

    if (button) button.disabled = false;
  }
}

/* =====================================
   LOGIN
===================================== */

async function login() {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    showMessage("authMsg", "Enter email and password.", true);
    return;
  }

  try {
    showMessage("authMsg", "Signing in...");

    const result = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    await checkPartnerApproval(result.user);

    currentUser = result.user;

    showMessage("authMsg", "Login successful.");

    const loginSection = $("signin")?.closest("section");

    if (loginSection) {
      loginSection.style.display = "none";
    }

    if ($("deliveryArea")) {
      $("deliveryArea").style.display = "block";
    }

    await loadAssignedOrders();

  } catch (error) {
    console.error("Delivery login error:", error);

    showMessage(
      "authMsg",
      error.message || "Login failed. Check account and Admin approval.",
      true
    );

    currentUser = null;
    assignedOrders = [];

    if (auth.currentUser) {
      await signOut(auth);
    }
  }
}

/* =====================================
   LOGOUT
===================================== */

async function logout() {
  try {
    await signOut(auth);

    currentUser = null;
    assignedOrders = [];

    if ($("deliveryArea")) {
      $("deliveryArea").style.display = "none";
    }

    const loginSection = $("signin")?.closest("section");

    if (loginSection) {
      loginSection.style.display = "block";
    }

    showMessage("authMsg", "Logged out.");

  } catch (error) {
    showMessage("authMsg", "Logout failed.", true);
  }
}

/* =====================================
   BUTTON EVENTS
===================================== */

$("signin")?.addEventListener("click", login);

$("signout")?.addEventListener("click", logout);

$("refreshOrders")?.addEventListener("click", loadAssignedOrders);

/* =====================================
   AUTH STATE
===================================== */

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentUser = null;
    assignedOrders = [];

    if ($("deliveryArea")) {
      $("deliveryArea").style.display = "none";
    }

    const loginSection = $("signin")?.closest("section");

    if (loginSection) {
      loginSection.style.display = "block";
    }

    return;
  }

  try {
    await checkPartnerApproval(user);

    currentUser = user;

    const loginSection = $("signin")?.closest("section");

    if (loginSection) {
      loginSection.style.display = "none";
    }

    if ($("deliveryArea")) {
      $("deliveryArea").style.display = "block";
    }

    await loadAssignedOrders();

  } catch (error) {
    console.error("Partner authorization error:", error);

    currentUser = null;
    assignedOrders = [];

    showMessage("authMsg", error.message, true);

    await signOut(auth);
  }
});
