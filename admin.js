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
  return Boolean(user && user.uid === OWNER_UID);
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
  try {
    await signOut(auth);
  } catch (error) {
    showMessage("authMsg", error.message);
  }
});

// LOGIN STATUS

onAuthStateChanged(auth, (user) => {
  currentUser = user;

  if (isOwner(user)) {
    $("adminArea").hidden = false;
    showMessage("authMsg", "Admin login successful!");

    loadProducts();
    loadOrders();
    loadCategories();
    loadOffers();
  } else {
    $("adminArea").hidden = true;

    if (user) {
      showMessage("authMsg", "ഈ അക്കൗണ്ടിന് Admin access ഇല്ല.");
      signOut(auth);
    } else {
      showMessage("authMsg", "Admin login ചെയ്യുക.");
    }
  }
});

// UPLOAD PRODUCT PHOTO TO CLOUDINARY

async function uploadProductPhoto(file) {
  if (!file) return "";

  if (!file.type.startsWith("image/")) {
    throw new Error("ഒരു Image file തിരഞ്ഞെടുക്കുക.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Photo size 5 MB-ൽ താഴെയായിരിക്കണം.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", "abi_express_products");

  const response = await fetch(
    "https://api.cloudinary.com/v1_1/fpceyhyj/image/upload",
    {
      method: "POST",
      body: formData
    }
  );

  const result = await response.json();

  if (!response.ok || !result.secure_url) {
    throw new Error(
      result.error?.message || "Photo upload പരാജയപ്പെട്ടു."
    );
  }

  return result.secure_url;
}

// ADD PRODUCT

$("saveProduct").addEventListener("click", async () => {
  if (!isOwner(currentUser)) return;

  const name = $("pName").value.trim();
  const category = $("pCategory").value.trim();
  const price = Number($("pPrice").value);
  const stock = Number($("pStock").value);
  const unit = $("pUnit").value.trim();
  const imageUrl = $("pImage").value.trim();

  const imageFile = $("pImageFile")?.files?.[0] || null;

  if (
    !name || !category || !unit ||
    !Number.isFinite(price) || price <= 0 ||
    !Number.isInteger(stock) || stock < 0
  ) {
    showMessage("productMsg", "ശരിയായ product details നൽകുക.");
    return;
  }

  if (!imageFile && !imageUrl) {
    showMessage(
      "productMsg",
      "Product Photo തിരഞ്ഞെടുക്കുക അല്ലെങ്കിൽ Image URL നൽകുക."
    );
    return;
  }

  const saveButton = $("saveProduct");
  saveButton.disabled = true;

  try {
    showMessage("productMsg", "Product photo upload ചെയ്യുന്നു...");

    const image = imageFile
      ? await uploadProductPhoto(imageFile)
      : imageUrl;

    showMessage("productMsg", "Product save ചെയ്യുന്നു...");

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

    showMessage("productMsg", "Product വിജയകരമായി ചേർത്തു!");

    $("pName").value = "";
    $("pCategory").value = "";
    $("pPrice").value = "";
    $("pStock").value = "";
    $("pUnit").value = "";
    $("pImage").value = "";

    if ($("pImageFile")) {
      $("pImageFile").value = "";
    }

    if ($("imagePreview")) {
      $("imagePreview").removeAttribute("src");
      $("imagePreview").style.display = "none";
    }

    loadProducts();

  } catch (error) {
    showMessage("productMsg", "Error: " + error.message);
  } finally {
    saveButton.disabled = false;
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

      if (p.image) {
        const image = document.createElement("img");
        image.src = p.image;
        image.alt = p.name || "Product";
        image.style.width = "120px";
        image.style.height = "100px";
        image.style.objectFit = "cover";
        image.style.borderRadius = "10px";
        image.loading = "lazy";
        card.appendChild(image);
      }

      const title = document.createElement("h3");
      title.textContent = p.name || "Product";

      const details = document.createElement("p");
      details.textContent =
        `${p.category || ""} | ₹${p.price} | Stock: ${p.stock} ${p.unit || ""}`;

      const priceInput = document.createElement("input");
      priceInput.type = "number";
      priceInput.min = "0.01";
      priceInput.step = "0.01";
      priceInput.placeholder = "New Price";
      priceInput.value = p.price ?? "";

      const stockInput = document.createElement("input");
      stockInput.type = "number";
      stockInput.min = "0";
      stockInput.step = "1";
      stockInput.placeholder = "New Stock";
      stockInput.value = p.stock ?? "";

      const updateButton = document.createElement("button");
      updateButton.textContent = "Update Price / Stock";

      updateButton.addEventListener("click", async () => {
        const newPrice = Number(priceInput.value);
        const newStock = Number(stockInput.value);

        if (
          !Number.isFinite(newPrice) || newPrice <= 0 ||
          !Number.isInteger(newStock) || newStock < 0
        ) {
          alert("ശരിയായ വിലയും സ്റ്റോക്കും നൽകുക.");
          return;
        }

        try {
          await updateDoc(doc(db, "products", item.id), {
            price: newPrice,
            stock: newStock,
            updatedAt: serverTimestamp()
          });

          alert("Product updated!");
          loadProducts();

        } catch (error) {
          alert(error.message);
        }
      });

      const deleteButton = document.createElement("button");
      deleteButton.textContent = "Delete Product";
      deleteButton.className = "danger";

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

// ADD NEW CATEGORY

$("addCategory").addEventListener("click", async () => {
  if (!isOwner(currentUser)) return;

  const name = $("categoryName").value.trim();
  const icon = $("categoryIcon").value.trim();

  if (!name) {
    showMessage("categoryMsg", "Category name നൽകുക.");
    return;
  }

  try {
    const snapshot = await getDocs(collection(db, "categories"));

    const alreadyExists = snapshot.docs.some((item) => {
      return (item.data().name || "").toLowerCase() === name.toLowerCase();
    });

    if (alreadyExists) {
      showMessage("categoryMsg", "ഈ Category ഇതിനകം ഉണ്ട്.");
      return;
    }

    await addDoc(collection(db, "categories"), {
      name,
      icon,
      active: true,
      createdAt: serverTimestamp()
    });

    showMessage("categoryMsg", "പുതിയ Category ചേർത്തു!");

    $("categoryName").value = "";
    $("categoryIcon").value = "";

    loadCategories();

  } catch (error) {
    showMessage("categoryMsg", error.message);
  }
});

// SHOW CATEGORIES

async function loadCategories() {
  if (!isOwner(currentUser)) return;

  const box = $("adminCategories");
  const datalist = $("categoryOptions");

  box.textContent = "Loading categories...";
  datalist.innerHTML = "";

  try {
    const snapshot = await getDocs(collection(db, "categories"));

    box.innerHTML = "";

    if (snapshot.empty) {
      box.textContent = "ഇതുവരെ പുതിയ Categories ചേർത്തിട്ടില്ല.";
      return;
    }

    snapshot.forEach((item) => {
      const category = item.data();

      const option = document.createElement("option");
      option.value = category.name || "";
      datalist.appendChild(option);

      const card = document.createElement("div");
      card.className = "card";

      const title = document.createElement("h3");
      title.textContent =
        `${category.icon || "📂"} ${category.name || "Category"}`;

      const status = document.createElement("p");
      status.textContent = category.active === false
        ? "Inactive"
        : "Active";

      const toggleButton = document.createElement("button");
      toggleButton.textContent = category.active === false
        ? "Activate"
        : "Deactivate";

      toggleButton.addEventListener("click", async () => {
        try {
          await updateDoc(doc(db, "categories", item.id), {
            active: category.active === false,
            updatedAt: serverTimestamp()
          });

          loadCategories();

        } catch (error) {
          alert(error.message);
        }
      });

      card.append(title, status, toggleButton);
      box.appendChild(card);
    });

  } catch (error) {
    box.textContent = error.message;
  }
}

// CREATE OFFER

$("saveOffer").addEventListener("click", async () => {
  if (!isOwner(currentUser)) return;

  const name = $("offerName").value.trim();
  const type = $("offerType").value;
  const value = Number($("offerValue").value);
  const scope = $("offerScope").value;
  const target = $("offerTarget").value.trim();
  const start = $("offerStart").value;
  const end = $("offerEnd").value;
  const maxQuantityText = $("offerMaxQuantity").value.trim();

  const active = $("offerActive").value === "true";

  const maxQuantity = maxQuantityText === ""
    ? null
    : Number(maxQuantityText);

  if (!name) {
    showMessage("offerMsg", "Offer name നൽകുക.");
    return;
  }

  if (
    type !== "free_delivery" &&
    (!Number.isFinite(value) || value <= 0)
  ) {
    showMessage("offerMsg", "ശരിയായ Discount Value നൽകുക.");
    return;
  }

  if (
    type === "percentage" &&
    (value <= 0 || value > 100)
  ) {
    showMessage("offerMsg", "Percentage 1 മുതൽ 100 വരെ നൽകുക.");
    return;
  }

  if (scope !== "all" && !target) {
    showMessage("offerMsg", "Category അല്ലെങ്കിൽ Product Name നൽകുക.");
    return;
  }

  if (!start || !end) {
    showMessage("offerMsg", "Offer Start, End തീയതികൾ നൽകുക.");
    return;
  }

  const startDate = new Date(start);
  const endDate = new Date(end);

  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    endDate <= startDate
  ) {
    showMessage("offerMsg", "ശരിയായ Start, End തീയതികൾ നൽകുക.");
    return;
  }

  if (
    maxQuantity !== null &&
    (!Number.isInteger(maxQuantity) || maxQuantity <= 0)
  ) {
    showMessage("offerMsg", "Maximum Quantity ശരിയായി നൽകുക.");
    return;
  }

  try {
    await addDoc(collection(db, "offers"), {
      name,
      type,
      value: type === "free_delivery" ? 0 : value,
      scope,
      target: scope === "all" ? "" : target,
      startAt: start,
      endAt: end,
      maxQuantity,
      active,
      createdAt: serverTimestamp()
    });

    showMessage("offerMsg", "Offer വിജയകരമായി ചേർത്തു!");

    $("offerName").value = "";
    $("offerValue").value = "";
    $("offerTarget").value = "";
    $("offerStart").value = "";
    $("offerEnd").value = "";
    $("offerMaxQuantity").value = "";

    loadOffers();

  } catch (error) {
    showMessage("offerMsg", error.message);
  }
});

// SHOW OFFERS

async function loadOffers() {
  if (!isOwner(currentUser)) return;

  const box = $("adminOffers");
  box.textContent = "Loading offers...";

  try {
    const snapshot = await getDocs(collection(db, "offers"));

    box.innerHTML = "";

    if (snapshot.empty) {
      box.textContent = "ഇതുവരെ Offers ചേർത്തിട്ടില്ല.";
      return;
    }

    snapshot.forEach((item) => {
      const offer = item.data();

      const card = document.createElement("div");
      card.className = "card";

      const title = document.createElement("h3");
      title.textContent = offer.name || "Offer";

      const typeNames = {
        percentage: "Percentage Discount",
        fixed: "Fixed Discount",
        free_delivery: "Free Delivery"
      };

      const details = document.createElement("p");

      let discountText = typeNames[offer.type] || offer.type;

      if (offer.type === "percentage") {
        discountText += `: ${offer.value}%`;
      } else if (offer.type === "fixed") {
        discountText += `: ₹${offer.value}`;
      }

      details.textContent =
        `${discountText} | Applies to: ${offer.scope || "all"}`
        + (offer.target ? ` (${offer.target})` : "");

      const dates = document.createElement("p");
      dates.textContent =
        `Start: ${offer.startAt || "-"} | End: ${offer.endAt || "-"}`;

      const status = document.createElement("p");
      status.textContent = offer.active === true
        ? "Status: Active"
        : "Status: Inactive";

      const toggleButton = document.createElement("button");
      toggleButton.textContent = offer.active === true
        ? "Deactivate Offer"
        : "Activate Offer";

      toggleButton.addEventListener("click", async () => {
        try {
          await updateDoc(doc(db, "offers", item.id), {
            active: offer.active !== true,
            updatedAt: serverTimestamp()
          });

          loadOffers();

        } catch (error) {
          alert(error.message);
        }
      });

      const deleteButton = document.createElement("button");
      deleteButton.textContent = "Delete Offer";
      deleteButton.className = "danger";

      deleteButton.addEventListener("click", async () => {
        if (!confirm("ഈ Offer delete ചെയ്യണോ?")) return;

        try {
          await deleteDoc(doc(db, "offers", item.id));
          loadOffers();
        } catch (error) {
          alert(error.message);
        }
      });

      card.append(
        title,
        details,
        dates,
        status,
        toggleButton,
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
        `Customer: ${order.name || order.customerName || ""}`
        + ` | Phone: ${order.phone || ""}`;

      const address = document.createElement("p");
      address.textContent =
        "Address: " + (order.address || "");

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
        address.appendChild(mapParagraph);

      } else {
        const noLocation = document.createElement("p");
        noLocation.textContent =
          "📍 Customer GPS location not available.";
        address.appendChild(noLocation);
      }

      const orderItems = Array.isArray(order.items)
        ? order.items
        : [];

      const itemsText = document.createElement("p");
      itemsText.textContent = "Items: " + orderItems.map((product) => {
        return `${product.name || "Product"} x ${product.quantity || 1}`;
      }).join(", ");

      const total = document.createElement("p");
      total.textContent =
        "Total: ₹" + Number(order.total || 0).toFixed(2);

      const status = document.createElement("p");
      status.textContent = "Status: " + (order.status || "placed");

      const statusSelect = document.createElement("select");

      const statuses = [
        ["placed", "Order Received"],
        ["confirmed", "Confirmed"],
        ["preparing", "Preparing"],
        ["out_for_delivery", "Out for Delivery"],
        ["delivered", "Delivered"],
        ["cancelled", "Cancelled"]
      ];

      statuses.forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;

        if ((order.status || "placed") === value) {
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
      partnerInput.value = order.partnerUid || "";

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
            status: "confirmed",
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
        itemsText,
        total,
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
