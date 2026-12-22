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
let ordersLoading = false;

let activeSearchQuery = "";

const UPI_MERCHANT_VPA = "";
const UPI_MERCHANT_NAME = "ABI Express Fresh Delivery";

const DELIVERY_WORKER_URL =
  "https://yellow-hat-1f0d.abiexpressfreshdelivery.workers.dev";

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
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

function normalizeSearch(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/* MULTILINGUAL PRODUCT NAMES */

function productName(p) {
  const lang = language();

  if (lang === "ml") {
    return p.nameMl || p.name || p.nameEn || p.nameTa || "";
  }

  if (lang === "ta") {
    return p.nameTa || p.name || p.nameEn || p.nameMl || "";
  }

  return p.nameEn || p.name || p.nameMl || p.nameTa || "";
}

function categoryName(c) {
  const lang = language();

  if (lang === "ml") return c.nameMl || c.name || "";
  if (lang === "ta") return c.nameTa || c.name || "";

  return c.nameEn || c.name || "";
}

function setLanguage(lang) {
  if (!["en", "ml", "ta"].includes(lang)) return;

  localStorage.setItem("abiLanguage", lang);

  renderCategories();
  renderProducts();
  renderCart();

  if (currentUser) {
    loadMyOrders();
  }
}

/* Allow the language selector in the HTML to call this function. */
window.setLanguage = setLanguage;

function getTotal() {
  return cart.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0
  );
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

  const searchText = normalizeSearch(activeSearchQuery);

  const filtered = productsList.filter(p => {
    const categoryMatch =
      selectedCategory === "all" ||
      p.category === selectedCategory ||
      p.categoryMl === selectedCategory ||
      p.categoryTa === selectedCategory ||
      p.categoryEn === selectedCategory;

    const searchFields = [
      p.name,
      p.nameMl,
      p.nameTa,
      p.nameEn,
      p.category,
      p.categoryMl,
      p.categoryTa,
      p.categoryEn,
      ...(Array.isArray(p.aliases) ? p.aliases : []),
      ...(Array.isArray(p.searchTerms) ? p.searchTerms : []),
      ...(Array.isArray(p.keywords) ? p.keywords : [])
    ];

    const searchable = normalizeSearch(searchFields.join(" "));

    const searchMatch =
      !searchText || searchable.includes(searchText);

    return categoryMatch && searchMatch;
  });

  if (!filtered.length) {
    area.textContent = "Product Not Available";
    return;
  }

  area.innerHTML = filtered.map(p => `
    <div class="product-card">
      ${p.image ? `
        <img src="${safe(p.image)}"
          alt="${safe(productName(p))}"
          style="width:100%;max-height:150px;object-fit:contain;">
      ` : ""}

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

      // Keep all three translations in the cart.
      name: product.name || product.nameEn || product.nameMl || product.nameTa || "Product",
      nameMl: product.nameMl || "",
      nameTa: product.nameTa || "",
      nameEn: product.nameEn || "",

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
          <span>
            ${safe(productName(item))} × ${item.quantity}
          </span>

          <strong>${money(item.price * item.quantity)}</strong>

          <button data-minus="${safe(item.id)}">−</button>
          <button data-plus="${safe(item.id)}">+</button>
          <button data-remove="${safe(item.id)}">Remove</button>
        </div>
      `).join("");

      area.querySelectorAll("[data-minus]").forEach(b =>
        b.addEventListener("click", () =>
          changeQuantity(b.dataset.minus, -1)
        )
      );

      area.querySelectorAll("[data-plus]").forEach(b =>
        b.addEventListener("click", () =>
          changeQuantity(b.dataset.plus, 1)
        )
      );

      area.querySelectorAll("[data-remove]").forEach(b =>
        b.addEventListener("click", () => {
          cart = cart.filter(i => i.id !== b.dataset.remove);
          renderCart();
        })
      );
    }
  }

  if (total) {
    total.textContent = "Total: " + money(getTotal());
  }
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

/* MANUAL SEARCH */

function performSearch() {
  activeSearchQuery = $("search")?.value || "";
  renderProducts();
}

$("searchButton")?.addEventListener("click", performSearch);

$("search")?.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    performSearch();
  }
});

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
  recognition.maxAlternatives = 1;

  recognition.onresult = event => {
    const recognizedText = event.results[0][0].transcript;

    if ($("search")) {
      $("search").value = recognizedText;
    }

    message(
      "voiceMessage",
      "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക."
    );
  };

  recognition.onerror = () => {
    message("voiceMessage", "Voice Search പ്രവർത്തിച്ചില്ല.", true);
  };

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

    message(
      "phoneAuthMsg",
      "OTP അയക്കാൻ കഴിഞ്ഞില്ല: " + error.message,
      true
    );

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

    message(
      "phoneAuthMsg",
      "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.",
      true
    );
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

/* DELIVERY OTP API */

async function createCustomerDeliveryCode(orderId) {
  if (!currentUser) {
    throw new Error("ദയവായി വീണ്ടും Login ചെയ്യുക.");
  }

  const idToken = await currentUser.getIdToken();

  const response = await fetch(
    DELIVERY_WORKER_URL + "/create-delivery-code",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + idToken
      },
      body: JSON.stringify({ orderId })
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.success !== true) {
    throw new Error(
      data.error || "Delivery Code ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല."
    );
  }

  return data;
}

function formatExpiry(expiresAt) {
  if (!expiresAt) return "";

  const date = new Date(Number(expiresAt) * 1000);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

/* AUTH STATE */

onAuthStateChanged(auth, user => {
  currentUser = user || null;

  if ($("placeOrder")) {
    $("placeOrder").disabled = !currentUser;
  }

  if (user) {
    message("authMsg", "Login വിജയിച്ചു.");
    loadMyOrders();
  } else {
    const area = $("myOrders");

    if (area) {
      area.textContent = "Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.";
    }
  }
});

/* CHECKOUT */

async function validateServicePin(pin) {
  try {
    const snap = await getDocs(
      query(
        collection(db, "serviceAreas"),
        where("active", "==", true)
      )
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
    message(
      "orderMsg",
      "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.",
      true
    );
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
      throw new Error(
        "UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക."
      );
    }

    /* Save all three product names with every order item. */
    const orderItems = cart.map(item => ({
      productId: item.id,

      name: item.name || item.nameEn || item.nameMl || item.nameTa || "Product",
      nameMl: item.nameMl || "",
      nameTa: item.nameTa || "",
      nameEn: item.nameEn || "",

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

      paymentStatus: payment === "COD"
        ? "pending_collection"
        : "pending",

      items: orderItems,
      total: getTotal(),
      status: "placed",
      partnerUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const orderRef = await addDoc(
      collection(db, "orders"),
      order
    );

    cart = [];
    renderCart();

    message(
      "orderMsg",
      "Order വിജയകരമായി നൽകി. Order ID: " + orderRef.id
    );

    await loadMyOrders();

  } catch (error) {
    console.error(error);
    message("orderMsg", error.message, true);

  } finally {
    button.disabled = false;
  }
});

/* MY ORDERS + DELIVERY CODE */

async function loadMyOrders() {
  const area = $("myOrders");

  if (!area || !currentUser || ordersLoading) return;

  ordersLoading = true;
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

    const orderCards = [];

    for (const d of snap.docs) {
      const order = d.data();

      let deliveryCodeHtml = "";

      if (order.status === "out_for_delivery") {
        try {
          const result = await createCustomerDeliveryCode(d.id);
          const expiry = formatExpiry(result.expiresAt);

          deliveryCodeHtml = `
            <div style="
              margin-top:14px;
              padding:15px;
              background:#eaf3ff;
              border:2px solid #1769e8;
              border-radius:12px;
              text-align:center;
            ">
              <p style="margin:0;color:#12366d;font-weight:bold;">
                🔐 Your Delivery Code
              </p>

              <div style="
                font-size:34px;
                font-weight:900;
                letter-spacing:9px;
                color:#1769e8;
                margin:10px 0;
              ">${safe(result.code)}</div>

              <p style="margin:5px 0;color:#12366d;">
                ഈ 4 അക്ക Code Delivery Partner-നോട് പറയുക.
              </p>

              <p style="margin:5px 0;font-size:12px;color:#52647d;">
                Expires: ${safe(expiry)}
              </p>

              <p style="margin:5px 0;font-size:12px;color:#52647d;">
                Code മറ്റാരുമായും പങ്കിടരുത്.
              </p>
            </div>
          `;

        } catch (error) {
          console.error("Delivery code error:", error);

          deliveryCodeHtml = `
            <div style="
              margin-top:12px;
              padding:12px;
              background:#fff4e5;
              border-radius:10px;
              color:#9a5700;
            ">
              <strong>Delivery Code ഇപ്പോൾ ലഭ്യമല്ല.</strong>

              <p style="margin:5px 0;">
                ${safe(error.message)}
              </p>

              <button type="button" data-refresh-orders>
                Refresh Orders
              </button>
            </div>
          `;
        }
      }

      /* Display order item names in the currently selected language. */
      const orderItemsHtml = (order.items || []).map(item => `
        ${safe(productName(item))} × ${Number(item.quantity || 0)}
      `).join(", ");

      orderCards.push(`
        <div class="order-card"
          style="
            background:white;
            border:1px solid #e5eaf2;
            border-radius:14px;
            padding:15px;
            margin:12px 0;
            overflow-wrap:anywhere;
          ">

          <h3>Order: ${safe(d.id)}</h3>

          <p>Status:
            <strong>${safe(order.status || "placed")}</strong>
          </p>

          <p>Payment: ${safe(order.payment || "COD")}</p>

          <p>Total: ${money(order.total)}</p>

          <p>Address: ${safe(order.address || "")}</p>

          <p>Items: ${orderItemsHtml}</p>

          ${deliveryCodeHtml}
        </div>
      `);
    }

    area.innerHTML = orderCards.join("") + `
      <button type="button" data-refresh-orders
        style="
          background:#1769e8;
          color:white;
          border:0;
          border-radius:9px;
          padding:12px 18px;
          font-weight:bold;
          margin:10px 0;
        ">
        Refresh My Orders
      </button>
    `;

    area.querySelectorAll("[data-refresh-orders]").forEach(button => {
      button.addEventListener("click", () => loadMyOrders());
    });

  } catch (error) {
    console.error(error);

    area.textContent =
      "Orders ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല: " + error.message;

  } finally {
    ordersLoading = false;
  }
}

/* AUTOMATIC ORDER REFRESH */

setInterval(() => {
  if (currentUser && !document.hidden) {
    loadMyOrders();
  }
}, 30000);

/* INITIAL LOAD */

loadProducts();
loadCategories();
loadOffers();
renderCart();
