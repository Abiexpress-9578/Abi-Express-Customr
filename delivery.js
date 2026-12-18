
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

// PARTNER LOGIN
$("signin").addEventListener("click", async () => {
  try {
    const email = $("email").value.trim();
    const password = $("password").value;

    if (!email || !password) {
      $("authMsg").textContent = "Email, password നൽകുക.";
      return;
    }

    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    $("authMsg").textContent = error.message;
  }
});

// PARTNER LOGOUT
$("signout").addEventListener("click", async () => {
  await signOut(auth);
});

// CHECK PARTNER APPROVAL
onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  if (!user) {
    $("deliveryArea").hidden = true;
    $("authMsg").textContent = "ലോഗിൻ ചെയ്യുക.";
    return;
  }

  try {
    const partnerRef = doc(db, "partners", user.email.toLowerCase());
    const partnerSnap = await getDoc(partnerRef);

    if (!partnerSnap.exists() || partnerSnap.data().approved !== true) {
      $("deliveryArea").hidden = true;
      $("authMsg").textContent =
        "നിങ്ങളുടെ അക്കൗണ്ടിന് Admin അംഗീകാരം ലഭിച്ചിട്ടില്ല.";
      await signOut(auth);
      return;
    }

    $("authMsg").textContent = "Delivery Partner Login Successful!";
    $("deliveryArea").hidden = false;

    loadAssignedOrders();

  } catch (error) {
    $("authMsg").textContent = error.message;
  }
});

// LOAD ASSIGNED ORDERS
async function loadAssignedOrders() {
  if (!currentUser) return;

  const box = $("assignedOrders");
  box.textContent = "Loading orders...";

  try {
    const ordersQuery = query(
      collection(db, "orders"),
      where("partnerUid", "==", currentUser.uid)
    );

    const snapshot = await getDocs(ordersQuery);

    box.innerHTML = "";

    if (snapshot.empty) {
      box.textContent = "ഇപ്പോൾ നിങ്ങൾക്ക് പുതിയ ഓർഡറുകൾ ഇല്ല.";
      return;
    }

    snapshot.forEach((item) => {
      const order = item.data();

      const card = document.createElement("div");
      card.className = "card";

      const heading = document.createElement("h3");
      heading.textContent = "Order: " + item.id;

      const customer = document.createElement("p");
      customer.textContent =
        "Customer: " + (order.name || order.customerName || "");

      const phone = document.createElement("p");
      phone.textContent =
        "Phone: " + (order.phone || "");

      const address = document.createElement("p");
      address.textContent =
        "Address: " + (order.address || "");

      const status = document.createElement("p");
      status.textContent =
        "Status: " + (order.status || "placed");

      const statusSelect = document.createElement("select");

      const statuses = [
        { value: "confirmed", label: "Confirmed" },
        { value: "preparing", label: "Preparing" },
        { value: "out_for_delivery", label: "Out for Delivery" },
        { value: "delivered", label: "Delivered" }
      ];

      statuses.forEach((item) => {
        const option = document.createElement("option");
        option.value = item.value;
        option.textContent = item.label;

        if (order.status === item.value) {
          option.selected = true;
        }

        statusSelect.appendChild(option);
      });

      const updateButton = document.createElement("button");
      updateButton.textContent = "Update Delivery Status";

      updateButton.addEventListener("click", async () => {
        try {
          await updateDoc(doc(db, "orders", item.id), {
            status: statusSelect.value,
            updatedAt: serverTimestamp()
          });

          alert("Delivery status updated!");
          loadAssignedOrders();

        } catch (error) {
          alert(error.message);
        }
      });

      card.append(
        heading,
        customer,
        phone,
        address,
        status,
        statusSelect,
        updateButton
      );

      box.appendChild(card);
    });

  } catch (error) {
    box.textContent = error.message;
  }
}
