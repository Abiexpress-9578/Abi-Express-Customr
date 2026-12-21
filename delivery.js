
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

showLogin();

async function verifyPartner(user) {
  if (!user || !user.email) {
    throw new Error("Login email ലഭ്യമല്ല.");
  }

  const email = user.email.trim().toLowerCase();
  const partnerRef = doc(db, "partners", email);
  const partnerSnap = await getDoc(partnerRef);

  if (!partnerSnap.exists()) {
    throw new Error(
      "Admin നിങ്ങളെ Delivery Partner ആയി ചേർത്തിട്ടില്ല."
    );
  }

  const partner = partnerSnap.data();

  if (partner.approved !== true) {
    throw new Error(
      "Admin നിങ്ങളുടെ അക്കൗണ്ട് ഇതുവരെ Approve ചെയ്തിട്ടില്ല."
    );
  }

  if (partner.disabled === true) {
    throw new Error(
      "നിങ്ങളുടെ Delivery Partner അക്കൗണ്ട് Disable ചെയ്തിരിക്കുന്നു."
    );
  }

  if (partner.uid && partner.uid !== user.uid) {
    throw new Error(
      "ഈ Email മറ്റൊരു Firebase അക്കൗണ്ടുമായി ബന്ധിപ്പിച്ചിരിക്കുന്നു."
    );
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

  return true;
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

    assignedOrders.innerHTML = "";

    if (snapshot.empty) {
      assignedOrders.textContent =
        "ഇപ്പോൾ നിങ്ങൾക്ക് Assign ചെയ്ത ഓർഡറുകളില്ല.";
      return;
    }

    snapshot.forEach((orderDoc) => {
      const order = orderDoc.data();
      const card = document.createElement("div");

      card.style.cssText =
        "background:#fff;padding:15px;margin:12px 0;border-radius:12px;border:1px solid #ddd;";

      const heading = document.createElement("h3");
      heading.textContent = "Order: " + orderDoc.id;

      const customer = document.createElement("p");
      customer.textContent =
        "Customer: " +
        (order.customerName || order.name || "ലഭ്യമല്ല");

      const phone = document.createElement("p");
      phone.textContent =
        "Phone: " +
        (order.phone || order.customerPhone || "ലഭ്യമല്ല");

      const address = document.createElement("p");
      address.textContent =
        "Address: " + (order.address || "ലഭ്യമല്ല");

      const status = document.createElement("p");
      status.textContent =
        "Status: " + (order.status || "placed");

      card.append(heading, customer, phone, address, status);

      const currentStatus = order.status || "placed";

      if (currentStatus === "placed") {
        addStatusButton(
          card,
          orderDoc.id,
          "placed",
          "confirmed",
          "Accept Order"
        );
      }

      if (currentStatus === "confirmed") {
        addStatusButton(
          card,
          orderDoc.id,
          "confirmed",
          "preparing",
          "Start Preparing"
        );
      }

      if (currentStatus === "preparing") {
        addStatusButton(
          card,
          orderDoc.id,
          "preparing",
          "out_for_delivery",
          "Start Delivery"
        );
      }

      if (currentStatus === "out_for_delivery") {
        const note = document.createElement("p");
        note.textContent =
          "Customer-ൽ നിന്ന് 4 അക്ക Delivery OTP വാങ്ങി താഴെ നൽകുക.";
        note.style.cssText =
          "color:#b45309;font-weight:bold;";

        const label = document.createElement("label");
        label.textContent = "4-Digit Delivery OTP";
        label.style.cssText =
          "display:block;margin-top:12px;font-weight:bold;";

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
        feedback.style.cssText =
          "font-weight:bold;margin-top:10px;";

        verifyButton.addEventListener("click", async () => {
          const code = input.value.trim();

          if (!/^\d{4}$/.test(code)) {
            feedback.textContent =
              "ദയവായി 4 അക്ക OTP നൽകുക.";
            feedback.style.color = "#c62828";
            return;
          }

          if (!auth.currentUser) {
            feedback.textContent =
              "Login കാലാവധി കഴിഞ്ഞു. വീണ്ടും Login ചെയ്യുക.";
            feedback.style.color = "#c62828";
            return;
          }

          verifyButton.disabled = true;
          input.disabled = true;
          verifyButton.textContent = "OTP പരിശോധിക്കുന്നു...";
          feedback.textContent = "";

          try {
            const idToken =
              await auth.currentUser.getIdToken();

            const response = await fetch(
              DELIVERY_WORKER_URL + "/verify-delivery-code",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": "Bearer " + idToken
                },
                body: JSON.stringify({
                  orderId: orderDoc.id,
                  code
                })
              }
            );

            const result = await response.json().catch(() => ({}));

            if (!response.ok || result.success !== true) {
              throw new Error(
                result.error || "OTP പരിശോധിക്കാൻ കഴിഞ്ഞില്ല."
              );
            }

            feedback.textContent =
              "വിജയിച്ചു! Order Delivered ആയി.";
            feedback.style.color = "#16803c";

            verifyButton.textContent = "Delivered Successfully";

            await loadAssignedOrders();

          } catch (error) {
            console.error(error);

            feedback.textContent =
              error.message || "OTP Verification പരാജയപ്പെട്ടു.";
            feedback.style.color = "#c62828";

            verifyButton.disabled = false;
            input.disabled = false;
            verifyButton.textContent =
              "Verify OTP & Complete Delivery";
          }
        });

        card.append(
          note,
          label,
          input,
          verifyButton,
          feedback
        );
      }

      if (currentStatus === "delivered") {
        const note = document.createElement("p");
        note.textContent = "Order Delivered.";
        note.style.color = "#16803c";
        card.appendChild(note);
      }

      if (currentStatus === "cancelled") {
        const note = document.createElement("p");
        note.textContent =
          "ഈ Order Cancel ചെയ്തിരിക്കുന്നു.";
        note.style.color = "#c62828";
        card.appendChild(note);
      }

      assignedOrders.appendChild(card);
    });

  } catch (error) {
    console.error(error);
    assignedOrders.textContent =
      "ഓർഡറുകൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല: " + error.message;
  }
}

function addStatusButton(
  card,
  orderId,
  expectedStatus,
  newStatus,
  buttonText
) {
  const button = document.createElement("button");

  button.textContent = buttonText;
  button.style.cssText =
    "background:#1769e0;color:white;border:0;padding:12px 18px;border-radius:8px;margin-top:8px;font-weight:bold;";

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
        throw new Error(
          "ഈ Order നിങ്ങൾക്ക് Assign ചെയ്തിട്ടില്ല."
        );
      }

      if (latestOrder.status !== expectedStatus) {
        throw new Error(
          "Order Status മാറിയിട്ടുണ്ട്. Refresh ചെയ്ത് വീണ്ടും നോക്കുക."
        );
      }

      await updateDoc(orderRef, {
        status: newStatus,
        updatedAt: serverTimestamp()
      });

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
