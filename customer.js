import {
  auth,
  db,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  collection,
  addDoc,
  getDocs,
  doc,
  query,
  where,
  serverTimestamp
} from "./common.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let productsList = [];
let categoriesList = [];
let offersList = [];
let cart = [];
let confirmationResult = null;
let recaptchaVerifier = null;
let selectedCategory = "all";

const UPI_MERCHANT_VPA = ""; // Payment setup വേണം
const UPI_MERCHANT_NAME = "ABI Express Fresh Delivery";

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[c]);
}

function money(value) {
  return "₹" + Number(value || 0).toFixed(2);
}

function message(id, text, error = false) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.style.color = error ? "#c62828" : "#16803c";
}

function language() {
  return localStorage.getItem("abiLanguage") || "en";
}

function productName(p) {
  const lang = language();
  if (lang === "ml") return p.nameMl || p.name || "";
  if (lang === "ta") return p.nameTa || p.name || "";
  return p.nameEn || p.name || "";
}

function categoryName(c) {
  const lang = language();
  if (lang === "ml") return c.nameMl || c.name || "";
  if (lang === "ta") return c.nameTa || c.name || "";
  return c.nameEn || c.name || "";
}

function setLanguage(lang) {
  localStorage.setItem("abiLanguage", lang);
  renderCategories();
  renderProducts();
  renderCart();
}

function getTotal() {
  return cart.reduce((sum, item) =>
    sum + Number(item.price) * item.quantity, 0);
}

/* PRODUCTS */

async function loadProducts() {
  const area = $("products");
  if (area) area.textContent = "Loading products...";

  try {
    const snap = await getDocs(collection(db, "products"));
    productsList = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    })).filter(p => p.active !== false);

    renderProducts();
  } catch (error) {
    console.error(error);
    if (area) area.textContent = "Products load ചെയ്യാൻ കഴിഞ്ഞില്ല.";
  }
}

function renderProducts() {
  const area = $("products");
  if (!area) return;

  const searchText = ($("search")?.value || "").trim().toLowerCase();

  const filtered = productsList.filter(p => {
    const categoryMatch =
      selectedCategory === "all" ||
      p.category === selectedCategory ||
      p.categoryMl === selectedCategory ||
      p.categoryTa === selectedCategory ||
      p.categoryEn === selectedCategory;

    const searchable = [
      p.name, p.nameMl, p.nameTa, p.nameEn,
      p.category, p.categoryMl, p.categoryTa,
      p.categoryEn, ...(p.aliases || []),
      ...(p.searchTerms || []), ...(p.keywords || [])
    ].join(" ").toLowerCase();

    return categoryMatch && searchable.includes(searchText);
  });

  if (!filtered.length) {
    area.textContent = "Product Not Available";
    return;
  }

  area.innerHTML = filtered.map(p => `
    <div class="product-card">
      ${p.image ? `<img src="${safe(p.image)}" alt="${safe(productName(p))}" style="width:100%;max-height:150px;object-fit:contain;">` : ""}
      <h3>${safe(productName(p))}</h3>
      <p>${money(p.price)} / ${safe(p.unit || "item")}</p>
      <p>${Number(p.stock || 0) > 0 ? "In Stock" : "Out of Stock"}</p>
      <button data-add="${safe(p.id)}"
        ${Number(p.stock || 0) <= 0 ? "disabled" : ""}>
        Add to Cart
      </button>
    </div>
  `).join("");

  area.querySelectorAll("[data-add]").forEach(button => {
    button.addEventListener("click", () => {
      addToCart(button.dataset.add);
    });
  });
}

function addToCart(id) {
  const product = productsList.find(p => p.id === id);
  if (!product) return;

  const existing = cart.find(i => i.id === id);

  if (existing) {
    if (existing.quantity >= Number(product.stock || 0)) {
      alert("Available stock മാത്രം ചേർക്കാം.");
      return;
    }
    existing.quantity++;
  } else {
    cart.push({
      id: product.id,
      name: product.name || product.nameEn || "Product",
      nameMl: product.nameMl || "",
      nameTa: product.nameTa || "",
      price: Number(product.price || 0),
      unit: product.unit || "item",
      quantity: 1
    });
  }

  renderCart();
}

/* CART */

function renderCart() {
  const area = $("cart");
  const total = $("cartTotal");

  if (area) {
    if (!cart.length) {
      area.textContent = "Your cart is empty.";
    } else {
      area.innerHTML = cart.map(item => `
        <div class="cart-item">
          <span>${safe(item.name)} × ${item.quantity}</span>
          <strong>${money(item.price * item.quantity)}</strong>
          <button data-minus="${safe(item.id)}">−</button>
          <button data-plus="${safe(item.id)}">+</button>
          <button data-remove="${safe(item.id)}">Remove</button>
        </div>
      `).join("");

      area.querySelectorAll("[data-minus]").forEach(b =>
        b.addEventListener("click", () => changeQuantity(b.dataset.minus, -1)));

      area.querySelectorAll("[data-plus]").forEach(b =>
        b.addEventListener("click", () => changeQuantity(b.dataset.plus, 1)));

      area.querySelectorAll("[data-remove]").forEach(b =>
        b.addEventListener("click", () => {
          cart = cart.filter(i => i.id !== b.dataset.remove);
          renderCart();
        }));
    }
  }

  if (total) total.textContent = money(getTotal());
}

function changeQuantity(id, amount) {
  const item = cart.find(i => i.id === id);
  const product = productsList.find(p => p.id === id);
  if (!item) return;

  const next = item.quantity + amount;

  if (next <= 0) {
    cart = cart.filter(i => i.id !== id);
  } else if (product && next <= Number(product.stock || 0)) {
    item.quantity = next;
  } else {
    alert("Available stock മാത്രം ചേർക്കാം.");
  }

  renderCart();
}

/* CATEGORIES */

async function loadCategories() {
  try {
    const snap = await getDocs(collection(db, "categories"));
    categoriesList = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));
    renderCategories();
  } catch (error) {
    console.error(error);
  }
}

function renderCategories() {
  const area = $("categories");
  if (!area) return;

  area.innerHTML = `
    <button data-category="all">All</button>
    ${categoriesList.map(c => `
      <button data-category="${safe(c.name || c.id)}">
        ${safe(categoryName(c))}
      </button>
    `).join("")}
  `;

  area.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      selectedCategory = button.dataset.category;
      renderProducts();
    });
  });
}

/* OFFERS */

async function loadOffers() {
  try {
    const snap = await getDocs(collection(db, "offers"));
    const now = new Date();

    offersList = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    })).filter(o => {
      if (o.active !== true) return false;
      if (o.startAt?.toDate && o.startAt.toDate() > now) return false;
      if (o.endAt?.toDate && o.endAt.toDate() < now) return false;
      return true;
    });

    const area = $("offers");
    if (!area) return;

    area.innerHTML = offersList.map(o => `
      <div class="offer-card">
        <h3>${safe(o.name || "Special Offer")}</h3>
        <p>${o.type === "percentage"
          ? safe(o.value) + "% OFF"
          : o.type === "free_delivery"
            ? "Free Delivery"
            : money(o.value) + " OFF"}</p>
      </div>
    `).join("");

  } catch (error) {
    console.error(error);
  }
}

/* SEARCH */

$("search")?.addEventListener("input", renderProducts);

/* VOICE SEARCH */

function startVoiceSearch(lang = "en-IN") {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert("ഈ Browser-ൽ Voice Search ലഭ്യമല്ല.");
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = lang;
  recognition.interimResults = false;

  recognition.onresult = event => {
    const text = event.results[0][0].transcript;
    if ($("search")) $("search").value = text;
    renderProducts();
  };

  recognition.onerror = () => alert("Voice Search പ്രവർത്തിച്ചില്ല.");
  recognition.start();
}

$("voiceSearch")?.addEventListener("click", () => {
  startVoiceSearch($("voiceLanguage")?.value || "en-IN");
});

/* PHONE OTP LOGIN */

$("sendOtp")?.addEventListener("click", async () => {
  const phone = $("phoneLogin")?.value.trim();

  if (!phone) {
    message("phoneAuthMsg", "Phone number നൽകുക.", true);
    return;
  }

  const formattedPhone = phone.startsWith("+")
    ? phone
    : "+91" + phone.replace(/\D/g, "");

  try {
    if (!recaptchaVerifier) {
      recaptchaVerifier = new RecaptchaVerifier(
        auth,
        "recaptcha-container",
        { size: "invisible" }
      );
    }

    confirmationResult = await signInWithPhoneNumber(
      auth,
      formattedPhone,
      recaptchaVerifier
    );

    if ($("otpSection")) $("otpSection").hidden = false;
    message("phoneAuthMsg", "OTP അയച്ചു. OTP നൽകുക.");
  } catch (error) {
    console.error(error);
    message("phoneAuthMsg", "OTP അയക്കാൻ കഴിഞ്ഞില്ല: " + error.message, true);
    recaptchaVerifier?.clear();
    recaptchaVerifier = null;
  }
});

$("verifyOtp")?.addEventListener("click", async () => {
  const otp = $("otpCode")?.value.trim();

  if (!confirmationResult || !otp) {
    message("phoneAuthMsg", "OTP നൽകുക.", true);
    return;
  }

  try {
    await confirmationResult.confirm(otp);
    message("phoneAuthMsg", "Phone Login വിജയിച്ചു.");
  } catch (error) {
    console.error(error);
    message("phoneAuthMsg", "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.", true);
  }
});

/* OPTIONAL EMAIL LOGIN */

$("signup")?.addEventListener("click", async () => {
  try {
    await createUserWithEmailAndPassword(
      auth,
      $("email")?.value.trim(),
      $("password")?.value
    );
    message("authMsg", "Account സൃഷ്ടിച്ചു.");
  } catch (error) {
    message("authMsg", error.message, true);
  }
});

$("signin")?.addEventListener("click", async () => {
  try {
    await signInWithEmailAndPassword(
      auth,
      $("email")?.value.trim(),
      $("password")?.value
    );
    message("authMsg", "Login വിജയിച്ചു.");
  } catch (error) {
    message("authMsg", error.message, true);
  }
});

$("signout")?.addEventListener("click", async () => {
  await signOut(auth);
  currentUser = null;
  message("authMsg", "Logout ചെയ്തു.");
});

/* AUTH STATE */

onAuthStateChanged(auth, user => {
  currentUser = user || null;

  if ($("placeOrder")) {
    $("placeOrder").disabled = !currentUser;
  }

  if (user) {
    message("authMsg", "Login വിജയിച്ചു.");
    loadMyOrders();
  }
});

/* CHECKOUT */

async function validateServicePin(pin) {
  try {
    const snap = await getDocs(
      query(collection(db, "serviceAreas"), where("active", "==", true))
    );

    if (snap.empty) return true;

    return snap.docs.some(d => {
      const data = d.data();
      return String(data.pincode || data.pinCode || "") === String(pin);
    });
  } catch (error) {
    console.error(error);
    throw new Error("Service PIN പരിശോധിക്കാൻ കഴിഞ്ഞില്ല.");
  }
}

$("placeOrder")?.addEventListener("click", async () => {
  if (!currentUser) {
    message("orderMsg", "ആദ്യം Login ചെയ്യുക.", true);
    return;
  }

  if (!cart.length) {
    message("orderMsg", "Cart ശൂന്യമാണ്.", true);
    return;
  }

  const customerName = $("customerName")?.value.trim();
  const phone = $("phone")?.value.trim();
  const address = $("address")?.value.trim();
  const pincode = $("pincode")?.value.trim();
  const payment = $("payment")?.value || "COD";

  if (!customerName || !phone || !address || !pincode) {
    message("orderMsg", "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.", true);
    return;
  }

  const button = $("placeOrder");
  button.disabled = true;

  try {
    const serviceable = await validateServicePin(pincode);

    if (!serviceable) {
      throw new Error("ഈ PIN Code-ൽ ഇപ്പോൾ Delivery ലഭ്യമല്ല.");
    }

    if (payment === "UPI" && !UPI_MERCHANT_VPA) {
      throw new Error("UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക.");
    }

    const orderItems = cart.map(item => ({
      productId: item.id,
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      unit: item.unit
    }));

    const order = {
      customerUid: currentUser.uid,
      customerEmail: currentUser.email || "",
      customerName,
      phone,
      address,
      pincode,
      payment,
      paymentStatus: payment === "COD" ? "pending_collection" : "pending",
      items: orderItems,
      total: getTotal(),
      status: "placed",
      partnerUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const orderRef = await addDoc(collection(db, "orders"), order);

    cart = [];
    renderCart();

    message("orderMsg", "Order വിജയകരമായി നൽകി. Order ID: " + orderRef.id);
    await loadMyOrders();

  } catch (error) {
    console.error(error);
    message("orderMsg", error.message, true);
  } finally {
    button.disabled = false;
  }
});

/* MY ORDERS */

async function loadMyOrders() {
  const area = $("myOrders");
  if (!area || !currentUser) return;

  area.textContent = "Orders പരിശോധിക്കുന്നു...";

  try {
    const ordersQuery = query(
      collection(db, "orders"),
      where("customerUid", "==", currentUser.uid)
    );

    const snap = await getDocs(ordersQuery);

    if (snap.empty) {
      area.textContent = "ഇതുവരെ Orders ഒന്നുമില്ല.";
      return;
    }

    area.innerHTML = snap.docs.map(d => {
      const order = d.data();

      return `
        <div class="order-card">
          <h3>Order: ${safe(d.id)}</h3>
          <p>Status: ${safe(order.status || "placed")}</p>
          <p>Payment: ${safe(order.payment || "COD")}</p>
          <p>Total: ${money(order.total)}</p>
          <p>Address: ${safe(order.address || "")}</p>
          <p>Items: ${(order.items || []).map(i =>
            safe(i.name) + " × " + Number(i.quantity || 0)
          ).join(", ")}</p>
        </div>
      `;
    }).join("");

  } catch (error) {
    console.error(error);
    area.textContent = "Orders ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല.";
  }
}

/* INITIAL LOAD */

loadProducts();
loadCategories();
loadOffers();
renderCart();
