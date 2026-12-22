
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
  query,
  where,
  serverTimestamp
} from "./common.js";

const $ = id => document.getElementById(id);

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

/* =========================================
   TRANSLATIONS
========================================= */

const ABI_TRANSLATIONS = {
  ml: {
    "All": "എല്ലാം",
    "Special Offers": "പ്രത്യേക ഓഫറുകൾ",
    "Fresh Products": "പുതിയ ഉൽപ്പന്നങ്ങൾ",
    "My Shopping Cart": "എന്റെ ഷോപ്പിംഗ് കാർട്ട്",
    "Customer Account": "ഉപഭോക്തൃ അക്കൗണ്ട്",
    "Login": "ലോഗിൻ",
    "Sign Up": "രജിസ്റ്റർ ചെയ്യുക",
    "Sign Out": "ലോഗ്ഔട്ട്",
    "Send OTP": "OTP അയയ്ക്കുക",
    "Verify OTP & Login": "OTP പരിശോധിച്ച് ലോഗിൻ ചെയ്യുക",
    "Delivery Details": "ഡെലിവറി വിവരങ്ങൾ",
    "Payment Method": "പണമടയ്ക്കുന്ന രീതി",
    "Cash on Delivery": "സാധനം ലഭിക്കുമ്പോൾ പണം നൽകുക",
    "Place My Order": "എന്റെ ഓർഡർ നൽകുക",
    "My Orders": "എന്റെ ഓർഡറുകൾ",
    "Search products...": "ഉൽപ്പന്നങ്ങൾ തിരയുക...",
    "Search": "തിരയുക",
    "Add to Cart": "കാർട്ടിൽ ചേർക്കുക",
    "In Stock": "സ്റ്റോക്കുണ്ട്",
    "Out of Stock": "സ്റ്റോക്കില്ല",
    "Your cart is empty.": "നിങ്ങളുടെ കാർട്ട് ശൂന്യമാണ്.",
    "Total:": "ആകെ:",
    "Remove": "നീക്കം ചെയ്യുക",
    "Product Not Available": "ഉൽപ്പന്നം ലഭ്യമല്ല",
    "Your full name": "നിങ്ങളുടെ മുഴുവൻ പേര്",
    "Mobile number": "മൊബൈൽ നമ്പർ",
    "Full delivery address": "പൂർണ്ണമായ ഡെലിവറി വിലാസം",
    "PIN code": "പിൻകോഡ്",
    "Email address (optional)": "ഇമെയിൽ വിലാസം (നിർബന്ധമില്ല)",
    "Password": "പാസ്‌വേഡ്",
    "Enter 6-digit OTP": "6 അക്ക OTP നൽകുക",
    "Order:": "ഓർഡർ:",
    "Status:": "നിലവാരം:",
    "Payment:": "പണമടയ്ക്കൽ:",
    "Address:": "വിലാസം:",
    "Items:": "ഉൽപ്പന്നങ്ങൾ:",
    "Your Delivery Code": "നിങ്ങളുടെ ഡെലിവറി കോഡ്",
    "Expires:": "കാലാവധി:",
    "Free Delivery": "സൗജന്യ ഡെലിവറി",
    "Pending Delivery": "ഡെലിവറി കാത്തിരിക്കുന്നു",
    "Completed Delivery": "പൂർത്തിയായ ഡെലിവറി",
    "Cancelled Delivery": "റദ്ദാക്കിയ ഡെലിവറി",
    "Returned Delivery": "തിരികെ നൽകിയ ഡെലിവറി",
    "Booking Date:": "ഓർഡർ തീയതി:",
    "Status Date:": "നിലവിലെ സ്റ്റാറ്റസ് തീയതി:",
    "Completed Date:": "പൂർത്തിയായ തീയതി:",
    "Cancelled Date:": "റദ്ദാക്കിയ തീയതി:",
    "Returned Date:": "തിരികെ നൽകിയ തീയതി:",
    "Cancel Reason:": "റദ്ദാക്കിയ കാരണം:",
    "Return Reason:": "തിരികെ നൽകിയ കാരണം:",
    "Refresh My Orders": "എന്റെ ഓർഡറുകൾ പുതുക്കുക",
    "Placed": "ഓർഡർ ലഭിച്ചു",
    "Confirmed": "ഓർഡർ സ്ഥിരീകരിച്ചു",
    "Preparing": "തയ്യാറാക്കുന്നു",
    "Out for delivery": "ഡെലിവറിക്ക് പുറപ്പെട്ടു",
    "Delivered": "വിതരണം ചെയ്തു",
    "Cancelled": "റദ്ദാക്കി",
    "Returned": "തിരികെ നൽകി",
    "COD": "സാധനം ലഭിക്കുമ്പോൾ പണം നൽകുക",
    "UPI": "UPI",
    "paid": "പണം ലഭിച്ചു",
    "pending": "കാത്തിരിക്കുന്നു",
    "pending_collection": "പണം ലഭിക്കാനുണ്ട്"
  },

  ta: {
    "All": "அனைத்தும்",
    "Special Offers": "சிறப்பு சலுகைகள்",
    "Fresh Products": "புதிய பொருட்கள்",
    "My Shopping Cart": "எனது வாங்கும் கூடை",
    "Customer Account": "வாடிக்கையாளர் கணக்கு",
    "Login": "உள்நுழைவு",
    "Sign Up": "பதிவு செய்யவும்",
    "Sign Out": "வெளியேறு",
    "Send OTP": "OTP அனுப்பவும்",
    "Verify OTP & Login": "OTP சரிபார்த்து உள்நுழையவும்",
    "Delivery Details": "விநியோக விவரங்கள்",
    "Payment Method": "பணம் செலுத்தும் முறை",
    "Cash on Delivery": "பொருள் கிடைக்கும்போது பணம் செலுத்தவும்",
    "Place My Order": "எனது ஆர்டரை பதிவு செய்யவும்",
    "My Orders": "எனது ஆர்டர்கள்",
    "Search products...": "பொருட்களைத் தேடுங்கள்...",
    "Search": "தேடுங்கள்",
    "Add to Cart": "கூடையில் சேர்க்கவும்",
    "In Stock": "இருப்பில் உள்ளது",
    "Out of Stock": "இருப்பில் இல்லை",
    "Your cart is empty.": "உங்கள் கூடை காலியாக உள்ளது.",
    "Total:": "மொத்தம்:",
    "Remove": "நீக்கவும்",
    "Product Not Available": "பொருள் கிடைக்கவில்லை",
    "Your full name": "உங்கள் முழுப் பெயர்",
    "Mobile number": "மொபைல் எண்",
    "Full delivery address": "முழு விநியோக முகவரி",
    "PIN code": "அஞ்சல் குறியீடு",
    "Email address (optional)": "மின்னஞ்சல் முகவரி (விருப்பமானது)",
    "Password": "கடவுச்சொல்",
    "Enter 6-digit OTP": "6 இலக்க OTP உள்ளிடவும்",
    "Order:": "ஆர்டர்:",
    "Status:": "நிலை:",
    "Payment:": "பணம் செலுத்துதல்:",
    "Address:": "முகவரி:",
    "Items:": "பொருட்கள்:",
    "Your Delivery Code": "உங்கள் விநியோகக் குறியீடு",
    "Expires:": "காலாவதி:",
    "Free Delivery": "இலவச விநியோகம்",
    "Pending Delivery": "நிலுவையில் உள்ள விநியோகம்",
    "Completed Delivery": "முடிக்கப்பட்ட விநியோகம்",
    "Cancelled Delivery": "ரத்து செய்யப்பட்ட விநியோகம்",
    "Returned Delivery": "திருப்பி வழங்கப்பட்ட விநியோகம்",
    "Booking Date:": "ஆர்டர் தேதி:",
    "Status Date:": "நிலை தேதி:",
    "Completed Date:": "முடிக்கப்பட்ட தேதி:",
    "Cancelled Date:": "ரத்து செய்யப்பட்ட தேதி:",
    "Returned Date:": "திருப்பி வழங்கிய தேதி:",
    "Cancel Reason:": "ரத்து செய்த காரணம்:",
    "Return Reason:": "திருப்பி வழங்கிய காரணம்:",
    "Refresh My Orders": "எனது ஆர்டர்களைப் புதுப்பிக்கவும்",
    "Placed": "ஆர்டர் பெறப்பட்டது",
    "Confirmed": "ஆர்டர் உறுதி செய்யப்பட்டது",
    "Preparing": "தயாராகிறது",
    "Out for delivery": "விநியோகத்திற்கு புறப்பட்டது",
    "Delivered": "வழங்கப்பட்டது",
    "Cancelled": "ரத்து செய்யப்பட்டது",
    "Returned": "திருப்பி வழங்கப்பட்டது",
    "COD": "பொருள் கிடைக்கும்போது பணம் செலுத்தவும்",
    "UPI": "UPI",
    "paid": "பணம் செலுத்தப்பட்டது",
    "pending": "நிலுவையில் உள்ளது",
    "pending_collection": "பணம் பெறப்பட வேண்டும்"
  }
};

/* =========================================
   LANGUAGE HELPERS
========================================= */

function language() {
  const selected = localStorage.getItem("abiLanguage") || "en";
  return ["en", "ml", "ta"].includes(selected) ? selected : "en";
}

function t(value) {
  const text = String(value ?? "");
  if (language() === "en") return text;
  return ABI_TRANSLATIONS[language()][text] || text;
}

function setLanguage(lang) {
  if (!["en", "ml", "ta"].includes(lang)) return;

  localStorage.setItem("abiLanguage", lang);
  renderCategories();
  renderProducts();
  renderCart();
  window.applyAbiAppLanguage?.(lang);

  if (currentUser) loadMyOrders();
}

window.setLanguage = setLanguage;

/* =========================================
   SAFE HELPERS
========================================= */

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

  el.textContent = t(text);
  el.style.color = error ? "#c62828" : "#16803c";
}

function normalizeSearch(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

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

function getTotal() {
  return cart.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0
  );
}

/* =========================================
   DATE AND TIME HELPERS
========================================= */

function timestampDate(value) {
  if (!value) return null;

  let date = null;

  if (typeof value.toDate === "function") {
    date = value.toDate();
  } else if (value.seconds) {
    date = new Date(value.seconds * 1000);
  } else {
    date = new Date(value);
  }

  if (!date || Number.isNaN(date.getTime())) return null;
  return date;
}

function formatOrderDate(value) {
  const date = timestampDate(value);
  if (!date) return "Not recorded";

  const locale =
    language() === "ml" ? "ml-IN" :
    language() === "ta" ? "ta-IN" : "en-IN";

  return date.toLocaleString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getStatusDate(order) {
  const status = order.status;

  const fields = {
    placed: ["placedAt", "createdAt"],
    confirmed: ["confirmedAt"],
    preparing: ["preparingAt"],
    out_for_delivery: ["outForDeliveryAt"],
    delivered: ["completedAt"],
    cancelled: ["cancelledAt"],
    returned: ["returnedAt"]
  };

  const possibleFields = fields[status] || ["updatedAt"];

  for (const field of possibleFields) {
    if (order[field]) return order[field];
  }

  return null;
}

function orderCategory(order) {
  if (order.status === "delivered") return "completed";
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "returned") return "returned";
  return "pending";
}

/* =========================================
   PRODUCTS
========================================= */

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
    if (area) area.textContent = "ഉൽപ്പന്നങ്ങൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല.";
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
    return categoryMatch && (!searchText || searchable.includes(searchText));
  });

  if (!filtered.length) {
    area.textContent = t("Product Not Available");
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

      <p>${Number(p.stock || 0) > 0
        ? safe(t("In Stock"))
        : safe(t("Out of Stock"))}</p>

      <button type="button"
        data-add="${safe(p.id)}"
        ${Number(p.stock || 0) <= 0 ? "disabled" : ""}>
        ${safe(t("Add to Cart"))}
      </button>
    </div>
  `).join("");

  area.querySelectorAll("[data-add]").forEach(button => {
    button.addEventListener("click", () => addToCart(button.dataset.add));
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

/* =========================================
   CART
========================================= */

function renderCart() {
  const area = $("cart");
  const total = $("cartTotal");

  if (area) {
    if (!cart.length) {
      area.textContent = t("Your cart is empty.");
    } else {
      area.innerHTML = cart.map(item => `
        <div class="cart-item">
          <span>${safe(productName(item))} × ${item.quantity}</span>
          <strong>${money(item.price * item.quantity)}</strong>
          <button type="button" data-minus="${safe(item.id)}">−</button>
          <button type="button" data-plus="${safe(item.id)}">+</button>
          <button type="button" data-remove="${safe(item.id)}">${safe(t("Remove"))}</button>
        </div>
      `).join("");

      area.querySelectorAll("[data-minus]").forEach(b =>
        b.addEventListener("click", () => changeQuantity(b.dataset.minus, -1))
      );

      area.querySelectorAll("[data-plus]").forEach(b =>
        b.addEventListener("click", () => changeQuantity(b.dataset.plus, 1))
      );

      area.querySelectorAll("[data-remove]").forEach(b =>
        b.addEventListener("click", () => {
          cart = cart.filter(i => i.id !== b.dataset.remove);
          renderCart();
        })
      );
    }
  }

  if (total) total.textContent = t("Total:") + " " + money(getTotal());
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

/* =========================================
   CATEGORIES
========================================= */

async function loadCategories() {
  const area = $("categories");
  if (area) area.textContent = "Loading categories...";

  try {
    const snap = await getDocs(collection(db, "categories"));

    categoriesList = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    renderCategories();
  } catch (error) {
    console.error(error);
    if (area) area.textContent = "വിഭാഗങ്ങൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല.";
  }
}

function renderCategories() {
  const area = $("categories");
  if (!area) return;

  area.innerHTML = `
    <button type="button" data-category="all">${safe(t("All"))}</button>
    ${categoriesList.map(c => `
      <button type="button" data-category="${safe(c.name || c.id)}">
        ${safe(categoryName(c))}
      </button>
    `).join("")}
  `;

  area.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      selectedCategory = button.dataset.category;
      renderCategories();
      renderProducts();
    });
  });
}

/* =========================================
   OFFERS
========================================= */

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

    renderOffers();
  } catch (error) {
    console.error(error);
  }
}

function renderOffers() {
  const area = $("offers");
  if (!area) return;

  area.innerHTML = offersList.map(o => `
    <div class="offer-card">
      <h3>${safe(o.name || t("Special Offers"))}</h3>
      <p>${o.type === "percentage"
        ? safe(o.value) + "% OFF"
        : o.type === "free_delivery"
          ? safe(t("Free Delivery"))
          : money(o.value) + " OFF"}</p>
    </div>
  `).join("");
}

/* =========================================
   SEARCH
========================================= */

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

/* =========================================
   VOICE SEARCH
========================================= */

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

    if ($("search")) $("search").value = recognizedText;

    message(
      "voiceMessage",
      "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക."
    );
  };

  recognition.onerror = error => {
    console.error(error);
    message("voiceMessage", "Voice Search പ്രവർത്തിച്ചില്ല.", true);
  };

  try {
    recognition.start();
  } catch (error) {
    console.error(error);
    message("voiceMessage", "Voice Search പ്രവർത്തിച്ചില്ല.", true);
  }
}

$("voiceSearch")?.addEventListener("click", () => {
  startVoiceSearch($("voiceLanguage")?.value || "en-IN");
});

/* =========================================
   PHONE OTP LOGIN
========================================= */

$("sendOtp")?.addEventListener("click", async () => {
  const phone = $("phoneLogin")?.value.trim();

  if (!phone) {
    message("phoneAuthMsg", "Phone number നൽകുക.", true);
    return;
  }

  const digits = phone.replace(/\D/g, "");
  const formattedPhone = phone.startsWith("+") ? phone : "+91" + digits;

  if (digits.length < 10) {
    message("phoneAuthMsg", "Phone number നൽകുക.", true);
    return;
  }

  const sendButton = $("sendOtp");
  if (sendButton) sendButton.disabled = true;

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

    try {
      recaptchaVerifier?.clear();
    } catch (clearError) {
      console.warn(clearError);
    }

    recaptchaVerifier = null;
  } finally {
    if (sendButton) sendButton.disabled = false;
  }
});

$("verifyOtp")?.addEventListener("click", async () => {
  const otp = $("otpCode")?.value.trim();

  if (!confirmationResult || !otp) {
    message("phoneAuthMsg", "OTP നൽകുക.", true);
    return;
  }

  const verifyButton = $("verifyOtp");
  if (verifyButton) verifyButton.disabled = true;

  try {
    await confirmationResult.confirm(otp);
    confirmationResult = null;
    message("phoneAuthMsg", "Phone Login വിജയിച്ചു.");
  } catch (error) {
    console.error(error);
    message("phoneAuthMsg", "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.", true);
  } finally {
    if (verifyButton) verifyButton.disabled = false;
  }
});

/* =========================================
   OPTIONAL EMAIL LOGIN
========================================= */

$("signup")?.addEventListener("click", async () => {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    message("authMsg", "Email, Password നൽകുക.", true);
    return;
  }

  try {
    await createUserWithEmailAndPassword(auth, email, password);
    message("authMsg", "Account സൃഷ്ടിച്ചു.");
  } catch (error) {
    console.error(error);
    message("authMsg", error.message, true);
  }
});

$("signin")?.addEventListener("click", async () => {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    message("authMsg", "Email, Password നൽകുക.", true);
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
    message("authMsg", "Login വിജയിച്ചു.");
  } catch (error) {
    console.error(error);
    message("authMsg", error.message, true);
  }
});

$("signout")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    currentUser = null;
    message("authMsg", "Logout ചെയ്തു.");
  } catch (error) {
    console.error(error);
    message("authMsg", error.message, true);
  }
});

/* =========================================
   DELIVERY OTP API
========================================= */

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
    throw new Error(data.error || "Delivery Code ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല.");
  }

  return data;
}

function formatExpiry(expiresAt) {
  if (!expiresAt) return "";

  const date = new Date(Number(expiresAt) * 1000);
  if (Number.isNaN(date.getTime())) return "";

  const locale =
    language() === "ml" ? "ml-IN" :
    language() === "ta" ? "ta-IN" : "en-IN";

  return date.toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

/* =========================================
   AUTH STATE
========================================= */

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
    if (area) area.textContent = t("Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.");
  }
});

/* =========================================
   SERVICE PIN VALIDATION
========================================= */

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

/* =========================================
   PLACE ORDER
========================================= */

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
  if (button) button.disabled = true;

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
    if (button) button.disabled = !currentUser;
  }
});

/* =========================================
   ORDER CATEGORY FILTER
========================================= */

let selectedOrderCategory = "pending";

const ORDER_CATEGORIES = [
  { id: "pending", label: "Pending Delivery" },
  { id: "completed", label: "Completed Delivery" },
  { id: "cancelled", label: "Cancelled Delivery" },
  { id: "returned", label: "Returned Delivery" }
];

function renderOrderTabs(area) {
  const tabs = document.createElement("div");
  tabs.className = "customer-order-tabs";

  tabs.style.cssText = `
    display:flex;
    flex-wrap:wrap;
    gap:8px;
    margin:12px 0;
  `;

  tabs.innerHTML = ORDER_CATEGORIES.map(category => `
    <button type="button"
      data-order-category="${category.id}"
      style="
        padding:10px 12px;
        border:0;
        border-radius:9px;
        background:${selectedOrderCategory === category.id ? "#1769e8" : "#edf1f6"};
        color:${selectedOrderCategory === category.id ? "white" : "#243247"};
        font-weight:bold;
      ">
      ${safe(t(category.label))}
    </button>
  `).join("");

  tabs.querySelectorAll("[data-order-category]").forEach(button => {
    button.addEventListener("click", () => {
      selectedOrderCategory = button.dataset.orderCategory;
      loadMyOrders();
    });
  });

  area.appendChild(tabs);
}

/* =========================================
   ORDER CARD
========================================= */

function renderCustomerOrderCard(order, orderId) {
  const category = orderCategory(order);
  const statusText = t(order.status || "placed");

  const bookingDate = formatOrderDate(order.createdAt);
  const statusDate = formatOrderDate(getStatusDate(order));

  const itemsHtml = (order.items || []).map(item => `
    ${safe(productName(item))} × ${Number(item.quantity || 0)}
  `).join(", ");

  let deliveryCodeHtml = "";

  const completedDate = order.status === "delivered"
    ? `<p><strong>${safe(t("Completed Date:"))}</strong> ${safe(formatOrderDate(order.completedAt))}</p>`
    : "";

  const cancelledDate = order.status === "cancelled"
    ? `
      <p><strong>${safe(t("Cancelled Date:"))}</strong> ${safe(formatOrderDate(order.cancelledAt))}</p>
      ${order.cancelledReason
        ? `<p><strong>${safe(t("Cancel Reason:"))}</strong> ${safe(order.cancelledReason)}</p>`
        : ""}
    `
    : "";

  const returnedDate = order.status === "returned"
    ? `
      <p><strong>${safe(t("Returned Date:"))}</strong> ${safe(formatOrderDate(order.returnedAt))}</p>
      ${order.returnReason
        ? `<p><strong>${safe(t("Return Reason:"))}</strong> ${safe(order.returnReason)}</p>`
        : ""}
    `
    : "";

  return {
    category,
    html: `
      <div class="order-card"
        style="
          background:white;
          border:1px solid #e5eaf2;
          border-radius:14px;
          padding:15px;
          margin:12px 0;
          overflow-wrap:anywhere;
        ">

        <h3>${safe(t("Order:"))} ${safe(orderId)}</h3>

        <p><strong>${safe(t("Booking Date:"))}</strong> ${safe(bookingDate)}</p>

        <p><strong>${safe(t("Status:"))}</strong>
          ${safe(statusText)}
        </p>

        <p><strong>${safe(t("Status Date:"))}</strong>
          ${safe(statusDate)}
        </p>

        ${completedDate}
        ${cancelledDate}
        ${returnedDate}

        <p>${safe(t("Payment:"))} ${safe(t(order.payment || "COD"))}</p>

        <p>${safe(t("Total:"))} ${money(order.total)}</p>

        <p>${safe(t("Address:"))} ${safe(order.address || "")}</p>

        <p>${safe(t("Items:"))} ${itemsHtml}</p>

        ${deliveryCodeHtml}
      </div>
    `
  };
}

/* =========================================
   MY ORDERS + DELIVERY CODE
========================================= */

async function loadMyOrders() {
  const area = $("myOrders");

  if (!area || !currentUser || ordersLoading) return;

  ordersLoading = true;
  area.textContent = t("Orders പരിശോധിക്കുന്നു...");

  try {
    const ordersQuery = query(
      collection(db, "orders"),
      where("customerUid", "==", currentUser.uid)
    );

    const snap = await getDocs(ordersQuery);

    if (snap.empty) {
      area.textContent = t("ഇതുവരെ Orders ഒന്നുമില്ല.");
      return;
    }

    const orders = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    orders.sort((a, b) => {
      const aDate = timestampDate(a.createdAt)?.getTime() || 0;
      const bDate = timestampDate(b.createdAt)?.getTime() || 0;
      return bDate - aDate;
    });

    const grouped = {
      pending: [],
      completed: [],
      cancelled: [],
      returned: []
    };

    for (const order of orders) {
      const category = orderCategory(order);
      grouped[category].push(order);
    }

    area.innerHTML = "";
    renderOrderTabs(area);

    const selectedOrders = grouped[selectedOrderCategory] || [];

    if (!selectedOrders.length) {
      const empty = document.createElement("p");
      empty.textContent = t("ഈ വിഭാഗത്തിൽ ഓർഡറുകളില്ല.");
      area.appendChild(empty);
    } else {
      for (const order of selectedOrders) {
        let card = renderCustomerOrderCard(order, order.id);

        if (order.status === "out_for_delivery") {
          try {
            const result = await createCustomerDeliveryCode(order.id);
            const expiry = formatExpiry(result.expiresAt);

            card.html = card.html.replace(
              "</div>\n      `",
              "</div>\n      `"
            );

            const codeHtml = `
              <div style="
                margin-top:14px;
                padding:15px;
                background:#eaf3ff;
                border:2px solid #1769e8;
                border-radius:12px;
                text-align:center;
              ">
                <p style="margin:0;color:#12366d;font-weight:bold;">
                  🔐 ${safe(t("Your Delivery Code"))}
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
                  ${safe(t("Expires:"))} ${safe(expiry)}
                </p>

                <p style="margin:5px 0;font-size:12px;color:#52647d;">
                  Code മറ്റാരുമായും പങ്കിടരുത്.
                </p>
              </div>
            `;

            card.html = card.html.replace(
              "</p>\n\n        <p>${safe(t(\"Payment:\"))}",
              "</p>\n\n        " + codeHtml + "\n\n        <p>${safe(t(\"Payment:\"))}"
            );

          } catch (error) {
            console.error("Delivery code error:", error);
          }
        }

        const wrapper = document.createElement("div");
        wrapper.innerHTML = card.html;
        area.appendChild(wrapper.firstElementChild);
      }
    }

    const refreshButton = document.createElement("button");
    refreshButton.type = "button";
    refreshButton.textContent = t("Refresh My Orders");
    refreshButton.style.cssText = `
      background:#1769e8;
      color:white;
      border:0;
      border-radius:9px;
      padding:12px 18px;
      font-weight:bold;
      margin:10px 0;
    `;
    refreshButton.addEventListener("click", () => loadMyOrders());

    area.appendChild(refreshButton);

  } catch (error) {
    console.error(error);
    area.textContent =
      t("Orders ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല:") + " " + error.message;
  } finally {
    ordersLoading = false;
  }
}

/* =========================================
   AUTOMATIC ORDER REFRESH
========================================= */

setInterval(() => {
  if (currentUser && !document.hidden && !ordersLoading) {
    loadMyOrders();
  }
}, 30000);

/* =========================================
   STATIC PAGE TRANSLATION
========================================= */

(function setupAbiAppTranslations() {
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();

  const dynamicAreas = [
    "#products",
    "#categories",
    "#cart",
    "#cartTotal",
    "#offers",
    "#myOrders"
  ].join(",");

  function isInsideDynamicArea(element) {
    return Boolean(element?.closest?.(dynamicAreas));
  }

  function translateTextNode(node, lang) {
    if (!originalText.has(node)) {
      originalText.set(node, node.nodeValue);
    }

    const original = originalText.get(node);

    if (lang === "en") {
      node.nodeValue = original;
      return;
    }

    const dictionary = ABI_TRANSLATIONS[lang];
    if (!dictionary) return;

    const trimmed = original.trim();
    if (!trimmed) return;

    const translated = dictionary[trimmed];

    if (translated) {
      node.nodeValue = original.replace(trimmed, translated);
    } else {
      node.nodeValue = original;
    }
  }

  function translateElementAttributes(element, lang) {
    if (!element || isInsideDynamicArea(element)) return;
    if (!element.matches("input, textarea, button")) return;

    if (!originalAttributes.has(element)) {
      originalAttributes.set(element, {
        placeholder: element.getAttribute("placeholder"),
        ariaLabel: element.getAttribute("aria-label"),
        title: element.getAttribute("title")
      });
    }

    const original = originalAttributes.get(element);
    const dictionary = ABI_TRANSLATIONS[lang] || {};

    [
      ["placeholder", original.placeholder],
      ["aria-label", original.ariaLabel],
      ["title", original.title]
    ].forEach(([attributeName, originalValue]) => {
      if (originalValue === null || originalValue === undefined) return;

      const translated = lang === "en"
        ? originalValue
        : (dictionary[originalValue] || originalValue);

      element.setAttribute(attributeName, translated);
    });
  }

  function translateStaticPage(lang) {
    const root = document.body;
    if (!root) return;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;

          if (!parent) return NodeFilter.FILTER_REJECT;

          if (
            parent.tagName === "SCRIPT" ||
            parent.tagName === "STYLE" ||
            parent.tagName === "NOSCRIPT"
          ) return NodeFilter.FILTER_REJECT;

          if (isInsideDynamicArea(parent)) return NodeFilter.FILTER_REJECT;

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    let node;
    while ((node = walker.nextNode())) {
      translateTextNode(node, lang);
    }

    root.querySelectorAll("input, textarea, button").forEach(element => {
      translateElementAttributes(element, lang);
    });

    const selector = $("appLanguage");
    if (selector && selector.value !== lang) selector.value = lang;

    document.documentElement.lang = lang;
  }

  window.applyAbiAppLanguage = function(lang) {
    const selected = ["en", "ml", "ta"].includes(lang) ? lang : "en";
    translateStaticPage(selected);
  };

  window.applyAbiAppLanguage(language());
})();

/* =========================================
   INITIAL LOAD
========================================= */

loadProducts();
loadCategories();
loadOffers();
renderCart();

window.applyAbiAppLanguage?.(language());
