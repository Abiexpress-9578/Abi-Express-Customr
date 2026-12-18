import {
  auth,
  db,
  OWNER_UID,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  setDoc,
  serverTimestamp
} from "./common.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;

function showMessage(id, message) {
  const box = $(id);
  if (box) box.textContent = message;
}

function isOwner(user) {
  return user &&
    OWNER_UID !== "PASTE_OWNER_UID_HERE" &&
    user.uid === OWNER_UID;
}

// ADMIN LOGIN
$("signin").addEventListener("click", async () => {
  try {
    const email = $("email").value.trim();
    const password = $("password").value;

    if (!email || !password) {
      showMessage("authMsg", "Email and password enter ചെയ്യുക.");
      return;
    }

    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    showMessage("authMsg", error.message);
  }
});

// ADMIN LOGOUT
$("signout").addEventListener("click", async () => {
  await signOut(auth);
});

// LOGIN STATUS
onAuthStateChanged(auth, (user) => {
  currentUser = user;

  if (isOwner(user)) {
    $("adminArea").hidden = false;
    showMessage("authMsg", "Admin login successful.");
    loadProducts();
    loadOrders();
  } else {
    $("adminArea").hidden = true;

    if (user) {
      showMessage("authMsg", "ഈ അക്കൗണ്ടിന് Admin access ഇല്ല.");
      signOut(auth);
    }
  }
});

// ADD PRODUCT
$("saveProduct").addEventListener("click", async () => {
  if (!isOwner(currentUser)) return;

  const name = $("pName").value.trim();
  const category = $("pCategory").value.trim();
  const price = Number($("pPrice").value);
  const stock = Number($("pStock").value);
  const unit = $("pUnit").value.trim();
  const image = $("pImage").value.trim();

  if (!name || !category || !unit ||
      !Number.isFinite(price) || price <= 0 ||
      !Number.isInteger(stock) || stock < 0) {
    showMessage("productMsg", "ശരിയായ product details നൽകുക.");
    return;
  }

  try {
    await addDoc(collection(db, "products"), {
      name,
      category,
      price,
      stock,
      unit,
      image,
      active: true,
      createdAt: serverTimestamp()
    });

    showMessage("productMsg", "Product ചേർത്തു!");

    $("pName").value = "";
    $("pCategory").value = "";
    $("pPrice").value = "";
    $("pStock").value = "";
    $("pUnit").value = "";
    $("pImage").value = "";

    loadProducts();
  } catch (error) {
    showMessage("productMsg", error.message);
  }
});

// SHOW PRODUCTS
async function loadProducts() {
  if (!isOwner(currentUser)) return;

  const box = $("adminProducts");
  box.textContent = "Loading products...";

  try {
    const snapshot = await getDocs(collection(db, "products"));
    box.innerHTML = "";

    if (snapshot.empty) {
      box.textContent = "ഇതുവരെ products ചേർത്തിട്ടില്ല.";
      return;
    }

    snapshot.forEach((item) => {
      const p = item.data();

      const card = document.createElement("div");
      card.className = "card";

      const title = document.createElement("h3");
      title.textContent = p.name || "Product";

      const details = document.createElement("p");
      details.textContent =
        `${p.category || ""} | ₹${p.price} | Stock: ${p.stock} ${p.unit || ""}`;

      const priceInput = document.createElement("input");
      priceInput.type = "number";
      priceInput.placeholder = "New Price";
      priceInput.value = p.price ?? "";

      const stockInput = document.createElement("input");
      stockInput.type = "number";
      stockInput.placeholder = "New Stock";
      stockInput.value = p.stock ?? "";

      const updateButton = document.createElement("button");
      updateButton.textContent = "Update Price / Stock";

      updateButton.addEventListener("click", async () => {
        const newPrice = Number(priceInput.value);
        const newStock = Number(stockInput.value);

        if (!Number.isFinite(newPrice) || newPrice <= 0 ||
            !Number.isInteger(newStock) || newStock < 0) {
          alert("ശരിയായ വിലയും സ്റ്റോക്കും നൽകുക.");
          return;
        }

        try {
          await updateDoc(doc(db, "products", item.id), {
            price: newPrice,
            stock: newStock
          });

          alert("Product updated!");
          loadProducts();
        } catch (error) {
          alert(error.message);
        }
      });

      const deleteButton = document.createElement("button");
      deleteButton.textContent = "Delete Product";

      deleteButton.addEventListener("click", async () => {
        if (!confirm("ഈ product delete ചെയ്യണോ?")) return;

        try {
          await deleteDoc(doc(db, "products", item.id));
          loadProducts();
        } catch (error) {
          alert(error.message);
        }
      });

      card.append(
        title,
        details,
        priceInput,
        stockInput,
        updateButton,
        deleteButton
      );

      box.appendChild(card);
    });
  } catch (error) {
    box.textContent = error.message;
  }
}

// SHOW CUSTOMER ORDERS
async function loadOrders() {
  if (!isOwner(currentUser)) return;

  const box = $("allOrders");
  box.textContent = "Loading orders...";

  try {
    const snapshot = await getDocs(collection(db, "orders"));
    box.innerHTML = "";

    if (snapshot.empty) {
      box.textContent = "ഇതുവരെ orders വന്നിട്ടില്ല.";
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
        `Customer: ${order.customerName || ""} | Phone: ${order.phone || ""}`;

      const address = document.createElement("p");
      address.textContent = "Address: " + (order.address || "");

      // CUSTOMER GPS LOCATION
      if (
        typeof order.latitude === "number" &&
        typeof order.longitude === "number"
      ) {
        const mapLink = document.createElement("a");

        mapLink.href =
          `https://www.google.com/maps?q=${order.latitude},${order.longitude}`;

        mapLink.target = "_blank";
        mapLink.rel = "noopener";
        mapLink.textContent = "📍 View Customer Location on Google Maps";

        const mapParagraph = document.createElement("p");
        mapParagraph.appendChild(mapLink);

        address.appendChild(document.createElement("br"));
        address.appendChild(mapParagraph);
      } else {
        const noLocation = document.createElement("p");
        noLocation.textContent = "📍 Customer GPS location not available.";
        address.appendChild(noLocation);
      }

      const status = document.createElement("p");
      status.textContent = "Status: " + (order.status || "New");

      const statusSelect = document.createElement("select");

      [
        "New",
        "Confirmed",
        "Preparing",
        "Out for Delivery",
        "Delivered",
        "Cancelled"
      ].forEach((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;

        if ((order.status || "New") === value) {
          option.selected = true;
        }

        statusSelect.appendChild(option);
      });

      const updateButton = document.createElement("button");
      updateButton.textContent = "Update Order Status";

      updateButton.addEventListener("click", async () => {
        try {
          await updateDoc(doc(db, "orders", item.id), {
            status: statusSelect.value,
            updatedAt: serverTimestamp()
          });

          alert("Order status updated!");
          loadOrders();
        } catch (error) {
          alert(error.message);
        }
      });

      const partnerInput = document.createElement("input");
      partnerInput.placeholder = "Delivery Partner UID";

      const assignButton = document.createElement("button");
      assignButton.textContent = "Assign Delivery Partner";

      assignButton.addEventListener("click", async () => {
        const partnerUid = partnerInput.value.trim();

        if (!partnerUid) {
          alert("Partner UID നൽകുക.");
          return;
        }

        try {
          await updateDoc(doc(db, "orders", item.id), {
            partnerUid,
            status: "Confirmed",
            updatedAt: serverTimestamp()
          });

          alert("Partner assigned!");
          loadOrders();
        } catch (error) {
          alert(error.message);
        }
      });

      card.append(
        heading,
        customer,
        address,
        status,
        statusSelect,
        updateButton,
        partnerInput,
        assignButton
      );

      box.appendChild(card);
    });
  } catch (error) {
    box.textContent = error.message;
  }
}

// APPROVE DELIVERY PARTNER
$("approvePartner").addEventListener("click", async () => {
  if (!isOwner(currentUser)) return;

  const name = $("partnerName").value.trim();
  const email = $("partnerEmail").value.trim().toLowerCase();

  if (!name || !email) {
    showMessage("partnerMsg", "Name, email എന്നിവ നൽകുക.");
    return;
  }

  try {
    await setDoc(doc(db, "partners", email), {
      name,
      email,
      approved: true,
      approvedAt: serverTimestamp()
    });

    showMessage("partnerMsg", "Delivery Partner approved!");

    $("partnerName").value = "";
    $("partnerEmail").value = "";
  } catch (error) {
    showMessage("partnerMsg", error.message);
  }
});
