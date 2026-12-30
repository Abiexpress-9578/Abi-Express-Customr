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
  getDoc,
  doc,
  query,
  where,
  serverTimestamp,
  setDoc
} from "./common.js";

const $ = id => document.getElementById(id);

let currentUser = null;
let productsList = [];
let categoriesList = [];
let offersList = [];
let cart = [];
try {
  const savedCart = JSON.parse(localStorage.getItem("abiCart"));
  if (Array.isArray(savedCart)) cart = savedCart;
} catch (error) {
  console.warn("Saved cart could not be read:", error);
}
let confirmationResult = null;
let recaptchaVerifier = null;
let selectedCategory = "all";
let activeSearchQuery = "";
let ordersLoading = false;
let savedAddresses = [];
let selectedAddressId = "home";
let newAddressCoordinates = null;

const UPI_MERCHANT_VPA = "";
const ADMIN_ORDER_PUSH_WORKER_URL = "https://abi-order-push.abishekthomas1995.workers.dev";
const DELIVERY_WORKER_URL =
  "https://yellow-hat-1f0d.abiexpressfreshdelivery.workers.dev";

const CLOUDINARY_CLOUD = "fpceyhyj";
const CLOUDINARY_PRESET = "abi_express_products";

const translations = {
  ml: {
    "All": "എല്ലാം",
    "Search products...": "ഉൽപ്പന്നങ്ങൾ തിരയുക...",
    "Add to Cart": "കാർട്ടിൽ ചേർക്കുക",
    "In Stock": "സ്റ്റോക്കുണ്ട്",
    "Out of Stock": "സ്റ്റോക്കില്ല",
    "Product Not Available": "ഉൽപ്പന്നം ലഭ്യമല്ല",
    "Your cart is empty.": "നിങ്ങളുടെ കാർട്ട് ശൂന്യമാണ്.",
    "Remove": "നീക്കം ചെയ്യുക",
    "Total:": "ആകെ:",
    "Loading products...": "ഉൽപ്പന്നങ്ങൾ ലോഡ് ചെയ്യുന്നു...",
    "Loading categories...": "വിഭാഗങ്ങൾ ലോഡ് ചെയ്യുന്നു...",
    "Special Offers": "പ്രത്യേക ഓഫറുകൾ",
    "Free Delivery": "സൗജന്യ ഡെലിവറി",
    "My Orders": "എന്റെ ഓർഡറുകൾ",
    "Your Delivery Code": "നിങ്ങളുടെ ഡെലിവറി കോഡ്",
    "Expires:": "കാലാവധി:",
    "Refresh My Orders": "ഓർഡറുകൾ പുതുക്കുക",
    "Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.": "ലോഗിൻ ചെയ്താൽ നിങ്ങളുടെ ഓർഡറുകൾ കാണാം.",
    "ഇതുവരെ Orders ഒന്നുമില്ല.": "ഇതുവരെ ഓർഡറുകളൊന്നുമില്ല.",
    "Orders പരിശോധിക്കുന്നു...": "ഓർഡറുകൾ പരിശോധിക്കുന്നു...",
    "Login വിജയിച്ചു.": "ലോഗിൻ വിജയിച്ചു.",
    "Logout ചെയ്തു.": "ലോഗ്ഔട്ട് ചെയ്തു.",
    "Phone number നൽകുക.": "മൊബൈൽ നമ്പർ നൽകുക.",
    "OTP അയച്ചു. OTP നൽകുക.": "OTP അയച്ചിട്ടുണ്ട്. OTP നൽകുക.",
    "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.": "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.",
    "ആദ്യം Login ചെയ്യുക.": "ആദ്യം ലോഗിൻ ചെയ്യുക.",
    "Cart ശൂന്യമാണ്.": "കാർട്ട് ശൂന്യമാണ്.",
    "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.": "പേര്, ഫോൺ, വിലാസം, പിൻകോഡ് എന്നിവ നൽകുക.",
    "ഈ PIN Code-ൽ ഇപ്പോൾ Delivery ലഭ്യമല്ല.": "ഈ പിൻകോഡിൽ ഇപ്പോൾ ഡെലിവറി ലഭ്യമല്ല.",
    "UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക.": "UPI പണമടയ്ക്കൽ ഇപ്പോൾ സജ്ജമാക്കിയിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക.",
    "Order വിജയകരമായി നൽകി. Order ID:": "ഓർഡർ വിജയകരമായി നൽകി. ഓർഡർ നമ്പർ:",
    "Available stock മാത്രം ചേർക്കാം.": "ലഭ്യമായ സ്റ്റോക്ക് മാത്രമേ ചേർക്കാനാകൂ.",
    "ഈ Browser-ൽ Voice Search ലഭ്യമല്ല.": "ഈ ബ്രൗസറിൽ ശബ്ദ തിരയൽ ലഭ്യമല്ല.",
    "Voice Search പ്രവർത്തിച്ചില്ല.": "ശബ്ദ തിരയൽ പ്രവർത്തിച്ചില്ല.",
    "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക.": "തിരയാനുള്ള വാക്കുകൾ ലഭിച്ചു. പരിശോധിച്ച് തിരയുക അമർത്തുക."
  },
  ta: {
    "All": "அனைத்தும்",
    "Search products...": "பொருட்களைத் தேடுங்கள்...",
    "Add to Cart": "கூடையில் சேர்க்கவும்",
    "In Stock": "இருப்பில் உள்ளது",
    "Out of Stock": "இருப்பில் இல்லை",
    "Product Not Available": "பொருள் கிடைக்கவில்லை",
    "Your cart is empty.": "உங்கள் கூடை காலியாக உள்ளது.",
    "Remove": "நீக்கவும்",
    "Total:": "மொத்தம்:",
    "Loading products...": "பொருட்கள் ஏற்றப்படுகின்றன...",
    "Loading categories...": "வகைகள் ஏற்றப்படுகின்றன...",
    "Special Offers": "சிறப்பு சலுகைகள்",
    "Free Delivery": "இலவச விநியோகம்",
    "My Orders": "எனது ஆர்டர்கள்",
    "Your Delivery Code": "உங்கள் விநியோகக் குறியீடு",
    "Expires:": "காலாவதி:",
    "Refresh My Orders": "ஆர்டர்களைப் புதுப்பிக்கவும்",
    "Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.": "உள்நுழைந்தால் உங்கள் ஆர்டர்களைக் காணலாம்.",
    "ഇതുവരെ Orders ഒന്നുമില്ല.": "இதுவரை ஆர்டர்கள் எதுவும் இல்லை.",
    "Orders പരിശോധിക്കുന്നു...": "ஆர்டர்கள் சரிபார்க்கப்படுகின்றன...",
    "Login വിജയിച്ചു.": "உள்நுழைவு வெற்றியடைந்தது.",
    "Logout ചെയ്തു.": "வெளியேறிவிட்டீர்கள்.",
    "Phone number നൽകുക.": "மொபைல் எண்ணை உள்ளிடவும்.",
    "OTP അയച്ചു. OTP നൽകുക.": "OTP அனுப்பப்பட்டது. OTP உள்ளிடவும்.",
    "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.": "OTP தவறானது. மீண்டும் சரிபார்க்கவும்.",
    "ആദ്യം Login ചെയ്യുക.": "முதலில் உள்நுழையவும்.",
    "Cart ശൂന്യമാണ്.": "கூடை காலியாக உள்ளது.",
    "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.": "பெயர், மொபைல் எண், முகவரி, அஞ்சல் குறியீடு ஆகியவற்றை உள்ளிடவும்.",
    "ഈ PIN Code-ൽ ഇപ്പോൾ Delivery ലഭ്യമല്ല.": "இந்த அஞ்சல் குறியீட்டில் தற்போது விநியோகம் இல்லை.",
    "UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക.": "UPI கட்டணம் இன்னும் அமைக்கப்படவில்லை. COD தேர்வு செய்யவும்.",
    "Order വിജയകരമായി നൽകി. Order ID:": "ஆர்டர் வெற்றிகரமாக பதிவு செய்யப்பட்டது. ஆர்டர் எண்:",
    "Available stock മാത്രം ചേർക്കാം.": "இருக்கும் கையிருப்பை மட்டுமே சேர்க்கலாம்.",
    "ഈ Browser-ൽ Voice Search ലഭ്യമല്ല.": "இந்த உலாவியில் குரல் தேடல் கிடைக்கவில்லை.",
    "Voice Search പ്രവർത്തിച്ചില്ല.": "குரல் தேடல் செயல்படவில்லை.",
    "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക.": "தேடல் சொற்கள் கிடைத்துள்ளன. சரிபார்த்து தேடவும்."
  }
};

function language() {
  const saved = localStorage.getItem("abiLanguage") || "en";
  return ["en", "ml", "ta"].includes(saved) ? saved : "en";
}

function t(value) {
  return translations[language()]?.[value] || value;
}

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

function productName(product) {
  if (language() === "ml") {
    return product.nameMl || product.name || product.nameEn || product.nameTa || "";
  }
  if (language() === "ta") {
    return product.nameTa || product.name || product.nameEn || product.nameMl || "";
  }
  return product.nameEn || product.name || product.nameMl || product.nameTa || "";
}

function getSubtotal() {
  return cart.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
}

function getOfferCalculation() {
  const subtotal = getSubtotal();
  if (!cart.length || !offersList.length) return { subtotal, discount:0, total:subtotal, offer:null, freeDeliveryOffer:null };
  const now = new Date();
  const candidates = [];
  for (const offer of offersList) {
    if (offer.active !== true) continue;
    const start = offer.startAt?.toDate ? offer.startAt.toDate() : offer.startAt ? new Date(offer.startAt) : null;
    const end = offer.endAt?.toDate ? offer.endAt.toDate() : offer.endAt ? new Date(offer.endAt) : null;
    if (start && !Number.isNaN(start.getTime()) && start > now) continue;
    if (end && !Number.isNaN(end.getTime()) && end < now) continue;
    const minimumOrderValue = Math.max(0, Number(offer.minimumOrderValue || 0));
    if (subtotal < minimumOrderValue) continue;
    let eligibleSubtotal = 0;
    for (const item of cart) {
      const product = productsList.find(p => p.id === item.id) || item;
      let matches = offer.scope === "all" || !offer.scope;
      if (offer.scope === "category") {
        const targetKey = categoryKey(offer.targetName || offer.target);
        matches = categoryMatches(product, offer.target) ||
          [product.category,product.categoryName,product.categoryEn,product.categoryMl,product.categoryTa].some(v => categoryKey(v) === targetKey);
      } else if (offer.scope === "product") {
        const targetKey = categoryKey(offer.target);
        const targetNameKey = categoryKey(offer.targetName || "");
        const productKeys = [product.id,product.name,product.nameEn,product.nameMl,product.nameTa].map(categoryKey);
        matches = productKeys.includes(targetKey) || (targetNameKey && productKeys.includes(targetNameKey));
      }
      if (!matches) continue;
      eligibleSubtotal += Number(item.price || 0) * Number(item.quantity || 0);
    }
    if (eligibleSubtotal <= 0 || offer.type === "free_delivery") continue;
    const value = Math.max(0,Number(offer.value || 0));
    const discount = offer.type === "percentage" ? eligibleSubtotal * Math.min(value,100) / 100 : Math.min(value,eligibleSubtotal);
    if (discount > 0) candidates.push({offer,discount});
  }
  candidates.sort((x,y) => y.discount - x.discount);
  const best = candidates[0] || null;
  const freeDeliveryOffer = offersList.find(o => {
    if (o.active !== true || o.type !== "free_delivery" || (o.scope && o.scope !== "all")) return false;
    const start = o.startAt?.toDate ? o.startAt.toDate() : o.startAt ? new Date(o.startAt) : null;
    const end = o.endAt?.toDate ? o.endAt.toDate() : o.endAt ? new Date(o.endAt) : null;
    return !(start && !Number.isNaN(start.getTime()) && start > now) &&
      !(end && !Number.isNaN(end.getTime()) && end < now) &&
      subtotal >= Math.max(0,Number(o.minimumOrderValue || 0));
  }) || null;
  const discount = best ? Math.round(best.discount * 100) / 100 : 0;
  return { subtotal, discount, total:Math.max(0,Math.round((subtotal-discount)*100)/100), offer:best?.offer || null, freeDeliveryOffer };
}
function getTotal() { return getOfferCalculation().total;}

function openPage(pageId) {
  if (typeof window.abiOpenPage === "function") {
    window.abiOpenPage(pageId);
  } else {
    document.querySelectorAll(".page").forEach(page => {
      page.classList.toggle("active", page.id === pageId);
    });
  }
}

function categoryMatches(product, category) {
  if (!category || category === "all") return true;

  const selected = getCustomerCategories().find(c => c.id === category);
  const rawValues = [
    product.category, product.categoryName, product.categoryMl,
    product.categoryTa, product.categoryEn, product.categoryId,
    product.categoryRef, product.category?.name, product.category?.label,
    product.category?.id
  ];
  const productKeys = rawValues.map(categoryKey).filter(Boolean);

  // Prefer the actual Firestore category document ID when available.
  if (selected && product.categoryId && String(product.categoryId) === String(selected.id)) {
    return true;
  }

  const selectedKeys = selected
    ? [selected.name, selected.nameMl, selected.nameTa, selected.nameEn,
       selected.categoryId, selected.id]
    : [String(category).replace(/^(derived|fallback)-/, "").replace(/-/g, " ")];

  const keys = selectedKeys.map(categoryKey).filter(Boolean);
  return productKeys.some(key => keys.includes(key));
}

/* LANGUAGE */

function setLanguage(lang) {
  if (!["en", "ml", "ta"].includes(lang)) return;

  localStorage.setItem("abiLanguage", lang);

  const selector = $("appLanguage");
  if (selector) selector.value = lang;

  document.documentElement.lang = lang;

  renderCategories();
  renderProducts();
  renderCart();
  renderOffers();

  if (currentUser) loadMyOrders();

  if (typeof window.applyAbiAppLanguage === "function") {
    window.applyAbiAppLanguage(lang);
  }
}

window.setLanguage = setLanguage;

/* PRODUCT CARD */

function productCard(product) {
  const stock = Number(product.stock || 0);
  const image = product.image || product.imageUrl || "";
  const inCart = cart.find(item => item.id === product.id);
  const quantity = Number(inCart?.quantity || 0);
  const control = quantity > 0
    ? `<div class="quantity-control" aria-label="Quantity controls">
         <button type="button" data-card-minus="${safe(product.id)}" aria-label="Decrease quantity">−</button>
         <strong>${quantity}</strong>
         <button type="button" data-card-plus="${safe(product.id)}" aria-label="Increase quantity" ${quantity >= stock ? "disabled" : ""}>+</button>
       </div>`
    : `<button type="button" class="add-button" data-add="${safe(product.id)}" ${stock <= 0 ? "disabled" : ""} aria-label="Add to cart">+</button>`;
  return `
    <article class="product">
      <div class="product-photo">
        ${image ? `<img src="${safe(image)}" alt="${safe(productName(product))}" loading="lazy">` : "🛒"}
      </div>
      <h3>${safe(productName(product))}</h3>
      <p>${money(product.price)} / ${safe(product.unit || "item")}</p>
      <p>${safe(t(stock > 0 ? "In Stock" : "Out of Stock"))}</p>
      ${control}
    </article>
  `;
}
function attachAddButtons(area) {
  area.querySelectorAll("[data-add]").forEach(button => {
    button.addEventListener("click", () => addToCart(button.dataset.add));
  });
  area.querySelectorAll("[data-card-minus]").forEach(button => {
    button.addEventListener("click", () => changeQuantity(button.dataset.cardMinus, -1));
  });
  area.querySelectorAll("[data-card-plus]").forEach(button => {
    button.addEventListener("click", () => addToCart(button.dataset.cardPlus));
  });
}

/* PRODUCTS */

async function loadProducts() {
  if ($("products")) $("products").textContent = t("Loading products...");
  const status = $("catalogStatus");
  if (status) status.textContent = "Firebase-ൽ നിന്ന് ഉൽപ്പന്നങ്ങൾ പരിശോധിക്കുന്നു...";

  try {
    const snap = await getDocs(collection(db, "products"));
    const allProducts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    productsList = allProducts
      .filter(product => product.active !== false && product.isActive !== false);

    if (status) {
      status.textContent = allProducts.length
        ? "കാറ്റലോഗ് ബന്ധം ശരിയാണ്: " + productsList.length + " സജീവ ഉൽപ്പന്നങ്ങൾ ലഭിച്ചു."
        : "Firebase ബന്ധം ലഭിച്ചു; പക്ഷേ products ശേഖരത്തിൽ ഒരു രേഖയും ലഭിച്ചില്ല.";
    }

    syncCartWithProducts();
    renderProducts();
    renderCart();
    if (!categoriesList.length) renderCategories();
  } catch (error) {
    console.error("Products:", error);
    const detail = error?.code ? error.code + " — " : "";
    const notice = "ഉൽപ്പന്നങ്ങൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല: " + detail + (error?.message || "ദയവായി വീണ്ടും ശ്രമിക്കുക.");
    if (status) status.textContent = notice;
    ["products", "homeProducts", "categoryProducts"].forEach(id => {
      const area = $(id);
      if (area) area.innerHTML = '<p class="empty-state">' + safe(notice) + '</p>';
    });
  }
}

/* Saved cart-ലെ വിലയും stock-ഉം പുതുക്കുന്നു */
function syncCartWithProducts() {
  cart = cart.flatMap(item => {
    const product = productsList.find(entry => entry.id === item.id);
    const stock = Number(product?.stock || 0);
    return stock > 0
      ? [{
          ...item,
          price: Number(product.price || 0),
          quantity: Math.min(item.quantity, stock)
        }]
      : [];
  });
  renderCart();
}

function getFilteredProducts(category = selectedCategory, search = activeSearchQuery) {
  const searchText = normalizeSearch(search);

  return productsList.filter(product => {
    if (!categoryMatches(product, category)) return false;

    const searchable = [
      product.name,
      product.nameMl,
      product.nameTa,
      product.nameEn,
      product.category,
      product.categoryMl,
      product.categoryTa,
      product.categoryEn,
      ...(product.aliases || []),
      ...(product.searchTerms || []),
      ...(product.keywords || [])
    ].join(" ");

    return !searchText ||
      normalizeSearch(searchable).includes(searchText);
  });
}

function renderProducts() {
  const filtered = getFilteredProducts();

  const mainArea = $("products");
  if (mainArea) {
    mainArea.innerHTML = filtered.length
      ? filtered.map(productCard).join("")
      : `<p>${safe(t("Product Not Available"))}</p>`;
    attachAddButtons(mainArea);
  }

  const homeArea = $("homeProducts");
  if (homeArea) {
    const homeItems = getFilteredProducts("all", "").slice(0, 8);
    homeArea.innerHTML = homeItems.length
      ? homeItems.map(productCard).join("")
      : `<p>${safe(t("Product Not Available"))}</p>`;
    attachAddButtons(homeArea);
  }

  const categoryArea = $("categoryProducts");
  if (categoryArea) {
    const categoryItems = getFilteredProducts(selectedCategory, "");
    categoryArea.innerHTML = categoryItems.length
      ? categoryItems.map(productCard).join("")
      : `<p>${safe(t("Product Not Available"))}</p>`;
    attachAddButtons(categoryArea);
  }
}

function addToCart(id) {
  const product = productsList.find(item => item.id === id);
  if (!product) return;

  const stock = Number(product.stock || 0);
  const existing = cart.find(item => item.id === id);

  if (stock <= 0) return;

  if (existing) {
    if (existing.quantity >= stock) {
      alert(t("Available stock മാത്രം ചേർക്കാം."));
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
      image: product.image || "",
      quantity: 1
    });
  }

  renderCart();
  renderProducts();
}

/* CART */

function renderCart() {
  localStorage.setItem("abiCart", JSON.stringify(cart));

  const area = $("cart");
  const total = $("cartTotal");
  const offerCalculation = getOfferCalculation();

  if (area) {
    if (!cart.length) {
      area.textContent = t("Your cart is empty.");
    } else {
      area.innerHTML = cart.map(item => `
        <div class="cart-row">
          <div>
            <strong>${safe(productName(item))}</strong>
            <p class="muted">${money(item.price)} × ${Number(item.quantity)}</p>
          </div>
          <div>
            <button class="tiny" data-minus="${safe(item.id)}">−</button>
            <button class="tiny" data-plus="${safe(item.id)}">+</button>
            <button class="tiny" data-remove="${safe(item.id)}">${safe(t("Remove"))}</button>
          </div>
          <strong>${money(item.price * item.quantity)}</strong>
        </div>
      `).join("");

      area.querySelectorAll("[data-minus]").forEach(button => {
        button.addEventListener("click", () =>
          changeQuantity(button.dataset.minus, -1));
      });

      area.querySelectorAll("[data-plus]").forEach(button => {
        button.addEventListener("click", () =>
          changeQuantity(button.dataset.plus, 1));
      });

      area.querySelectorAll("[data-remove]").forEach(button => {
        button.addEventListener("click", () => {
          cart = cart.filter(item => item.id !== button.dataset.remove);
          renderCart();
          renderProducts();
        });
      });
    }
  }

  if (total) {
    if (offerCalculation.discount > 0 && offerCalculation.offer) {
      total.innerHTML = '<span class="cart-total-subline">Subtotal: ' + money(offerCalculation.subtotal) + '</span>' +
        '<span class="cart-total-discount">' + safe(offerCalculation.offer.name || "Offer") + ' (' +
        (offerCalculation.offer.type === "percentage" ? safe(offerCalculation.offer.value) + "%" : money(offerCalculation.offer.value)) +
        ' OFF): −' + money(offerCalculation.discount) + '</span>' +
        '<span class="cart-total-payable">Total to Pay: ' + money(offerCalculation.total) + '</span>';
    } else total.textContent = t("Total:") + " " + money(offerCalculation.total);
    if (offerCalculation.freeDeliveryOffer) total.innerHTML += '<span class="cart-total-discount">🎉 Free Delivery Offer Available</span>';
  }

  const cartCount = $("cartCount");
  if (cartCount) {
    cartCount.textContent = cart.reduce((sum, item) => sum + item.quantity, 0);
  }
}

function changeQuantity(id, amount) {
  const item = cart.find(entry => entry.id === id);
  const product = productsList.find(entry => entry.id === id);
  if (!item || !product) return;

  const next = item.quantity + amount;

  if (next <= 0) {
    cart = cart.filter(entry => entry.id !== id);
  } else if (next <= Number(product.stock || 0)) {
    item.quantity = next;
  } else {
    alert(t("Available stock മാത്രം ചേർക്കാം."));
  }

  renderCart();
  renderProducts();
}

/* CATEGORIES */

async function loadCategories() {
  const area = $("categories");
  if (area) area.innerHTML = '<p class="loading-state">Loading categories…</p>';

  try {
    const snap = await getDocs(collection(db, "categories"));
    categoriesList = snap.docs.map((d, index) => ({
      id: d.id,
      ...d.data(),
      _position: index
    })).filter(category => category.active !== false);

    renderCategories();
    renderProducts();
    renderCart();
  } catch (error) {
    console.error("Categories:", error);
    // Keep category tiles derived from the product catalogue if category reads fail.
    categoriesList = [];
    renderCategories();
    if (area && !area.children.length) {
      area.innerHTML = '<p class="empty-state">Categories are temporarily unavailable.</p>';
    }
  }
}

function categoryName(category) {
  if (language() === "ml") return category.nameMl || category.name || category.nameEn || "";
  if (language() === "ta") return category.nameTa || category.name || category.nameEn || "";
  return category.nameEn || category.name || category.nameMl || category.nameTa || "";
}

function categoryKey(value) {
  const raw = normalizeSearch(typeof value === "object" && value
    ? value.name || value.label || value.id || ""
    : value);
  return raw.replace(/[^\p{L}\p{N}]+/gu, "");
}

function getCustomerCategories() {
  const byKey = new Map();

  categoriesList.filter(c => c.active !== false).forEach((category, index) => {
    const key = categoryKey(category.name || category.nameEn || category.id);
    if (!key) return;
    byKey.set(key, { ...category, _sort: Number(category.order ?? index) });
  });

  // If a category document is missing or its name was not linked to a product,
  // derive a visible tile from the category saved on that product.
  productsList.forEach(product => {
    const raw = product.category || product.categoryName ||
      product.categoryEn || product.categoryMl || product.categoryTa ||
      product.categoryId || product.categoryRef;
    const name = typeof raw === "object" ? (raw.name || raw.label || raw.id) : raw;
    const key = categoryKey(name);
    if (!key || byKey.has(key)) return;
    const iconMap = {
      vegetables: "🥬", vegetable: "🥬", fruits: "🍎", fruit: "🍎",
      rice: "🌾", grocery: "🛒", dairy: "🥛", milk: "🥛",
      bakery: "🍞", drinks: "🥤", fish: "🐟", water: "💧"
    };
    byKey.set(key, {
      id: "derived-" + key,
      name: String(name),
      icon: iconMap[key] || "🛍️",
      _sort: 1000 + byKey.size,
      _derived: true
    });
  });

  return [...byKey.values()].sort((a,b) => a._sort - b._sort);
}

function categoryCard(category) {
  const image = category.image || category.photo || category.imageUrl || "";
  const icon = category.icon || "🛍️";
  return `
    <button type="button" class="category-tile"
      data-category="${safe(category.id)}" aria-label="${safe(categoryName(category))}">
      <span class="category-visual">
        ${image
          ? `<img src="${safe(image)}" alt="" loading="lazy">`
          : `<span class="category-emoji">${safe(icon)}</span>`}
      </span>
      <span class="category-label">${safe(categoryName(category))}</span>
    </button>
  `;
}

function selectCategory(id) {
  selectedCategory = id;
  activeSearchQuery = "";
  if ($("search")) $("search").value = "";

  const category = getCustomerCategories().find(item => item.id === id);
  const title = $("selectedCategoryTitle");
  if (title) title.textContent = category ? categoryName(category) : t("All");

  renderCategories();
  renderProducts();
  openPage("categoryPage");

  const section = $("categoryProductsSection");
  if (section) {
    section.hidden = false;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderCategories() {
  const visibleCategories = getCustomerCategories();
  const cards = visibleCategories.map(categoryCard).join("");

  ["categories", "homeCategories"].forEach(id => {
    const area = $(id);
    if (!area) return;
    area.innerHTML = cards;
    area.querySelectorAll("[data-category]").forEach(button => {
      button.addEventListener("click", () => selectCategory(button.dataset.category));
    });
  });
}

/* OFFERS */

async function loadOffers() {
  try {
    const snap = await getDocs(collection(db, "offers"));
    const now = new Date();

    offersList = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(offer => {
        if (offer.active !== true) return false;
        if (offer.startAt?.toDate && offer.startAt.toDate() > now) return false;
        if (offer.endAt?.toDate && offer.endAt.toDate() < now) return false;
        return true;
      });

    renderOffers();
    renderCart();
  } catch (error) {
    console.error("Offers:", error);
  }
}

function offerDateTime(value) {
  if (!value) return "നിശ്ചയിച്ചിട്ടില്ല";
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "നിശ്ചയിച്ചിട്ടില്ല";
  return date.toLocaleString("en-IN", {
    day:"2-digit", month:"short", year:"numeric",
    hour:"2-digit", minute:"2-digit", hour12:true
  });
}

function openOfferDetails(offerId) {
  const offer = offersList.find(item => item.id === offerId);
  if (!offer) return;
  const old = $("abiOfferDetails");
  if (old) old.remove();

  const typeText = offer.type === "percentage"
    ? `${safe(offer.value)}% Discount`
    : offer.type === "free_delivery" ? "Free Delivery" : `${money(offer.value)} Discount`;
  const scopeText = offer.scope === "category" ? "Category Offer"
    : offer.scope === "product" ? "Product Offer" : "All Products Offer";
  const minValue = Number(offer.minimumOrderValue || 0);
  const detail = document.createElement("div");
  detail.id = "abiOfferDetails";
  detail.style.cssText = "position:fixed;inset:0;z-index:99999;background:#0009;display:flex;align-items:center;justify-content:center;padding:16px";
  detail.innerHTML = `
    <section style="background:#fff;color:#183b24;width:100%;max-width:430px;max-height:88vh;overflow:auto;border-radius:18px;padding:16px;box-shadow:0 12px 40px #0004">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <h2 style="margin:0;font-size:20px">${safe(offer.name || "Offer Details")}</h2>
        <button type="button" data-offer-close style="border:0;border-radius:50%;width:36px;height:36px;font-size:22px;background:#edf5ee">×</button>
      </div>
      ${offer.image ? `<img src="${safe(offer.image)}" alt="" style="width:100%;max-height:190px;object-fit:cover;border-radius:12px;margin-top:12px">` : ""}
      <h2 style="color:#087832;margin:14px 0 6px">${typeText}</h2>
      <p><b>Offer applies to:</b> ${scopeText}</p>
      ${offer.targetName ? `<p><b>Category / Product:</b> ${safe(offer.targetName)}</p>` : ""}
      <p><b>Minimum Order Value:</b> ₹${safe(minValue)}</p>
      <p><b>Offer starts:</b> ${safe(offerDateTime(offer.startAt))}</p>
      <p><b>Offer ends:</b> ${safe(offerDateTime(offer.endAt))}</p>
      <p style="font-size:12px;color:#607267">ഓഫർ നിബന്ധനകൾ ബാധകം.</p>
      <button type="button" data-offer-go style="width:100%;padding:13px;border:0;border-radius:12px;background:#087832;color:white;font-weight:800;font-size:15px">Shop This Offer</button>
    </section>`;
  document.body.appendChild(detail);
  detail.addEventListener("click", event => {
    if (event.target === detail || event.target.closest("[data-offer-close]")) {
      detail.remove();
    } else if (event.target.closest("[data-offer-go]")) {
      detail.remove();
      let categoryId = "";
      if (offer.scope === "category") {
        const target = String(offer.target || "");
        const targetName = categoryKey(offer.targetName || target);
        const category = getCustomerCategories().find(item =>
          String(item.id) === target || [item.name,item.nameMl,item.nameTa,item.nameEn].some(v => categoryKey(v) === targetName)
        );
        categoryId = category?.id || "";
      } else if (offer.scope === "product") {
        const target = String(offer.target || "");
        const targetName = categoryKey(offer.targetName || target);
        const product = productsList.find(item =>
          String(item.id) === target || [item.name,item.nameEn,item.nameMl,item.nameTa].some(v => categoryKey(v) === targetName)
        );
        categoryId = product?.categoryId || product?.category || "";
        const matchingCategory = getCustomerCategories().find(item =>
          String(item.id) === String(categoryId) ||
          [item.name,item.nameMl,item.nameTa,item.nameEn].some(v => categoryKey(v) === categoryKey(categoryId))
        );
        categoryId = matchingCategory?.id || "";
      }
      if (categoryId) selectCategory(categoryId);
      else openPage("categoriesPage");
    }
  });
}

function renderOffers() {
  const area = $("offers");
  if (!area) return;

  area.innerHTML = offersList.map(offer => `
    <button type="button" class="offer-card${offer.image ? " has-image" : ""}" data-offer-id="${safe(offer.id)}" aria-label="View offer details">
      ${offer.image ? `<img class="offer-card-image" src="${safe(offer.image)}" alt="${safe(offer.name || "Offer")}" loading="lazy">` : ""}
      <span class="offer-card-copy">
        <h3>${safe(offer.name || t("Special Offers"))}</h3>
        <p>${offer.type === "percentage"
            ? safe(offer.value) + "% OFF"
            : offer.type === "free_delivery"
              ? safe(t("Free Delivery"))
              : money(offer.value) + " OFF"}</p>
        <small>View Offer Details ›</small>
      </span>
    </button>
  `).join("");
  area.querySelectorAll("[data-offer-id]").forEach(button => {
    button.addEventListener("click", () => openOfferDetails(button.dataset.offerId));
  });
}

/* SEARCH */

function performSearch() {
  activeSearchQuery = $("search")?.value || "";
  selectedCategory = "all";
  renderProducts();
}

$("searchButton")?.addEventListener("click", performSearch);

$("search")?.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    performSearch();
  }
});

$("voiceSearch")?.addEventListener("click", () => {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert(t("ഈ Browser-ൽ Voice Search ലഭ്യമല്ല."));
    return;
  }

  const recognition = new SpeechRecognition();
  const voiceLanguage = $("voiceLanguage")?.value || "en-IN";

  recognition.lang = voiceLanguage;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = event => {
    const words = event.results[0][0].transcript;
    if ($("search")) $("search").value = words;
    message("voiceMessage",
      "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക.");
  };

  recognition.onerror = () => {
    message("voiceMessage", "Voice Search പ്രവർത്തിച്ചില്ല.", true);
  };

  recognition.start();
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
  try {
    await signOut(auth);
    currentUser = null;
    message("authMsg", "Logout ചെയ്തു.");
  } catch (error) {
    message("authMsg", error.message, true);
  }
});

/* CUSTOMER DELIVERY CODE */

async function createCustomerDeliveryCode(orderId) {
  if (!currentUser) throw new Error("ദയവായി വീണ്ടും Login ചെയ്യുക.");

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

  const locale = language() === "ml"
    ? "ml-IN"
    : language() === "ta" ? "ta-IN" : "en-IN";

  return date.toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

/* ACCOUNT PROFILE + CLOUD-SAVED DELIVERY ADDRESSES */

function profileStorageKey() {
  return currentUser ? "abiCustomerProfile_" + currentUser.uid : "";
}

function addressKey(address) {
  return String(address?.id || "");
}

function updateHomeAddress() {
  const title = $("homeAddressTitle");
  const detail = $("homeAddressText");
  if (!title || !detail) return;
  const address = $("address")?.value.trim() || "";
  const pincode = $("pincode")?.value.trim() || "";
  if (address) {
    title.textContent = "Delivery Address";
    detail.textContent = [address, pincode].filter(Boolean).join(" • ");
  } else {
    title.textContent = "Add Home";
    detail.textContent = "Add your delivery address";
  }
}

function profileDataFromFields() {
  return {
    name: $("customerName")?.value.trim() || "",
    phone: $("phone")?.value.trim() || currentUser?.phoneNumber || "",
    address: $("address")?.value.trim() || "",
    pincode: $("pincode")?.value.trim() || "",
    photo: $("profilePhotoPreview")?.src || ""
  };
}

async function persistCustomerProfile(extra = {}) {
  if (!currentUser) throw new Error("ആദ്യം Login ചെയ്യുക.");
  const profile = profileDataFromFields();
  const payload = {
    ...profile,
    addresses: savedAddresses,
    selectedAddressId,
    updatedAt: serverTimestamp(),
    ...extra
  };
  await setDoc(doc(db, "customers", currentUser.uid), payload, { merge: true });
  try { localStorage.setItem(profileStorageKey(), JSON.stringify(payload)); } catch (_) {}
  updateHomeAddress();
}

function renderSavedAddresses() {
  const list = $("savedAddressList");
  if (!list) return;
  list.replaceChildren();

  if (!savedAddresses.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "ആദ്യം നിങ്ങളുടെ Profile & Home Address സേവ് ചെയ്യുക.";
    list.appendChild(empty);
    return;
  }

  savedAddresses.forEach(address => {
    const label = document.createElement("label");
    label.className = "saved-address-option";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "deliveryAddressChoice";
    radio.value = addressKey(address);
    radio.checked = addressKey(address) === selectedAddressId;
    radio.addEventListener("change", () => {
      selectedAddressId = addressKey(address);
      const form = $("newAddressSection");
      if (form) form.hidden = true;
      renderSavedAddresses();
      persistCustomerProfile().catch(error => console.error("Address selection save:", error));
    });

    const details = document.createElement("span");
    details.className = "saved-address-details";
    const heading = document.createElement("strong");
    heading.textContent = (address.label || (addressKey(address) === "home" ? "Saved Address" : "Other Address")) +
      (addressKey(address) === "home" ? " • Home" : "");
    const recipient = document.createElement("span");
    recipient.textContent = [address.recipientName || address.name, address.phone].filter(Boolean).join(" • ");
    const addressText = document.createElement("span");
    addressText.textContent = [address.address, address.pincode].filter(Boolean).join(", ");
    details.append(heading, recipient, addressText);
    label.append(radio, details);
    list.appendChild(label);
  });
}

async function loadProfile() {
  if (!currentUser) return;
  let saved = {};
  try {
    const snapshot = await getDoc(doc(db, "customers", currentUser.uid));
    if (snapshot.exists()) {
      saved = snapshot.data() || {};
    } else {
      saved = JSON.parse(localStorage.getItem(profileStorageKey()) || "{}");
    }
  } catch (error) {
    console.warn("Cloud profile could not be read; using local copy:", error);
    try { saved = JSON.parse(localStorage.getItem(profileStorageKey()) || "{}"); } catch (_) {}
  }

  if ($("customerName") && saved.name) $("customerName").value = saved.name;
  if ($("phone")) $("phone").value = saved.phone || currentUser.phoneNumber || "";
  if ($("address") && saved.address) $("address").value = saved.address;
  if ($("pincode") && saved.pincode) $("pincode").value = saved.pincode;
  if ($("profilePhotoPreview") && saved.photo) $("profilePhotoPreview").src = saved.photo;

  savedAddresses = Array.isArray(saved.addresses) ? saved.addresses : [];
  const hasHome = savedAddresses.some(item => item.id === "home");
  if (!hasHome && saved.address) {
    savedAddresses.unshift({
      id: "home",
      label: "Home",
      recipientName: saved.name || "",
      phone: saved.phone || currentUser.phoneNumber || "",
      address: saved.address,
      pincode: saved.pincode || "",
      isDefault: true
    });
  }
  selectedAddressId = saved.selectedAddressId || "home";
  if (!savedAddresses.some(item => item.id === selectedAddressId)) {
    selectedAddressId = savedAddresses[0]?.id || "home";
  }
  renderSavedAddresses();
  updateHomeAddress();
}

async function saveProfile() {
  if (!currentUser) {
    message("profileMsg", "ആദ്യം Login ചെയ്യുക.", true);
    return false;
  }

  const profile = profileDataFromFields();
  if (!profile.name || !profile.phone || !profile.address || !profile.pincode) {
    message("profileMsg", "പേര്, ഫോൺ നമ്പർ, വിലാസം, PIN Code എന്നിവ നൽകുക.", true);
    return false;
  }

  const home = {
    id: "home",
    label: "Home",
    recipientName: profile.name,
    phone: profile.phone,
    address: profile.address,
    pincode: profile.pincode,
    isDefault: true
  };
  savedAddresses = [home, ...savedAddresses.filter(item => item.id !== "home")];
  selectedAddressId = selectedAddressId || "home";

  try {
    await persistCustomerProfile();
    renderSavedAddresses();
    message("profileMsg", "Profile & Home Address സേവ് ചെയ്തു.");
    return true;
  } catch (error) {
    console.error(error);
    message("profileMsg", "Profile സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല: " + error.message, true);
    return false;
  }
}

$("saveProfileButton")?.addEventListener("click", saveProfile);

$("addNewAddressButton")?.addEventListener("click", () => {
  const section = $("newAddressSection");
  if (section) section.hidden = !section.hidden;
  if (section && !section.hidden) {
    $("newRecipientName").value = $("customerName")?.value || "";
    $("newPhone").value = $("phone")?.value || currentUser?.phoneNumber || "";
    $("newAddress").value = "";
    $("newPincode").value = "";
    newAddressCoordinates = null;
  }
});

$("getNewAddressLocation")?.addEventListener("click", async () => {
  const note = $("newAddressLocationMsg");
  if (!navigator.geolocation) {
    if (note) note.textContent = "ഈ ഫോണിൽ Location ലഭ്യമല്ല.";
    return;
  }
  if (note) note.textContent = "ലൊക്കേഷൻ കണ്ടെത്തുന്നു...";
  navigator.geolocation.getCurrentPosition(position => {
    newAddressCoordinates = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude
    };
    if (note) note.textContent = "ലൊക്കേഷൻ ചേർത്തു.";
  }, error => {
    console.warn("Address location:", error);
    if (note) note.textContent = "ലൊക്കേഷൻ ലഭിച്ചില്ല. Location permission അനുവദിച്ച് വീണ്ടും ശ്രമിക്കുക.";
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
});

$("saveNewAddressButton")?.addEventListener("click", async () => {
  if (!currentUser) return message("orderMsg", "ആദ്യം Login ചെയ്യുക.", true);
  const address = {
    id: "address_" + Date.now(),
    label: "Delivery Address",
    recipientName: $("newRecipientName")?.value.trim() || "",
    phone: $("newPhone")?.value.trim() || "",
    address: $("newAddress")?.value.trim() || "",
    pincode: $("newPincode")?.value.trim() || "",
    ...(newAddressCoordinates || {})
  };
  if (!address.recipientName || !address.address || !address.pincode) {
    message("orderMsg", "പേര്, പൂർണ്ണ വിലാസം, PIN Code എന്നിവ നൽകുക. അധിക ഫോൺ നമ്പർ ആവശ്യമില്ലെങ്കിൽ ഒഴിവാക്കാം.", true);
    return;
  }
  savedAddresses = [...savedAddresses.filter(item => item.id !== address.id), address];
  selectedAddressId = address.id;
  try {
    await persistCustomerProfile();
    renderSavedAddresses();
    $("newAddressSection").hidden = true;
    message("orderMsg", "പുതിയ വിലാസം സേവ് ചെയ്തു. ഇനി ഈ വിലാസം തിരഞ്ഞെടുക്കാം.");
  } catch (error) {
    console.error(error);
    message("orderMsg", "വിലാസം സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല: " + error.message, true);
  }
});

$("profilePhotoInput")?.addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    message("profileMsg", "ഒരു Image തിരഞ്ഞെടുക്കുക.", true);
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    message("profileMsg", "Image 5 MB-ൽ താഴെയായിരിക്കണം.", true);
    return;
  }
  const preview = $("profilePhotoPreview");
  if (preview) preview.src = URL.createObjectURL(file);
  const button = $("saveProfileButton");
  if (button) button.disabled = true;
  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_PRESET);
    formData.append("folder", "customer_profiles");
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`,
      { method: "POST", body: formData }
    );
    const result = await response.json();
    if (!response.ok || !result.secure_url) {
      throw new Error(result.error?.message || "Photo upload failed.");
    }
    if (preview) preview.src = result.secure_url;
    await persistCustomerProfile();
    message("profileMsg", "Profile photo updated.");
  } catch (error) {
    console.error(error);
    message("profileMsg", "Photo upload failed: " + error.message, true);
  } finally {
    if (button) button.disabled = false;
    event.target.value = "";
  }
});

/* AUTH STATE */

onAuthStateChanged(auth, user => {
  currentUser = user || null;

  if ($("placeOrder")) $("placeOrder").disabled = !user;

  if (user) {
    message("authMsg", "Login വിജയിച്ചു.");

    if ($("phone") && user.phoneNumber && !$("phone").value) {
      $("phone").value = user.phoneNumber;
    }

    loadProfile().catch(error => console.error("Profile load failed:", error));
    loadMyOrders();
  } else {
    if ($("myOrders")) {
      $("myOrders").textContent = t("Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.");
    }
  }
});

/* SERVICE PIN VALIDATION */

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

/* STORE AVAILABILITY + OPTIONAL CUSTOMER GPS */
async function ensureStoreIsOnline() {
  const snapshot = await getDoc(doc(db, "appSettings", "storeStatus"));
  if (!snapshot.exists() || snapshot.data().online !== true) {
    throw new Error("Owner is offline. ഇപ്പോൾ ഓർഡർ സ്വീകരിക്കുന്നില്ല. പിന്നീട് വീണ്ടും ശ്രമിക്കുക.");
  }
}

async function refreshStoreAvailability() {
  const note = $("storeAvailabilityMessage");
  if (!note) return;

  try {
    const snapshot = await getDoc(doc(db, "appSettings", "storeStatus"));
    const online = snapshot.exists() && snapshot.data().online === true;
    note.hidden = false;
    note.className = online ? "store-online-note" : "store-offline-note";
    note.textContent = online
      ? "ABI Express ഇപ്പോൾ ഓൺലൈനിലാണ്. നിങ്ങൾക്ക് ഓർഡർ ചെയ്യാം."
      : "Owner is offline. ഉൽപ്പന്നങ്ങൾ കാർട്ടിൽ ചേർക്കാം; ഇപ്പോൾ ഓർഡർ സ്ഥിരീകരിക്കാൻ കഴിയില്ല.";
  } catch (error) {
    console.error("Store availability:", error);
    note.hidden = false;
    note.className = "store-offline-note";
    note.textContent = "സ്റ്റോർ ലഭ്യത പരിശോധിക്കാൻ കഴിഞ്ഞില്ല. ഓർഡർ സ്ഥിരീകരിക്കുന്നതിന് മുമ്പ് വീണ്ടും ശ്രമിക്കുക.";
  }
}

function getOptionalCustomerLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      position => resolve({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });
}

/* PLACE ORDER */

$("placeOrder")?.addEventListener("click", async () => {
  if (!currentUser) {
    message("orderMsg", "ആദ്യം Login ചെയ്യുക.", true);
    return;
  }

  if (!cart.length) {
    message("orderMsg", "Cart ശൂന്യമാണ്.", true);
    return;
  }

  const chosenAddress = savedAddresses.find(item => item.id === selectedAddressId);
  if (!chosenAddress) {
    message("orderMsg", "ആദ്യം Profile & Home Address സേവ് ചെയ്യുക, അല്ലെങ്കിൽ Add New Address തിരഞ്ഞെടുക്കുക.", true);
    return;
  }
  const customerName = chosenAddress.recipientName || chosenAddress.name || $("customerName")?.value.trim() || "";
  const phone = chosenAddress.phone || $("phone")?.value.trim() || currentUser.phoneNumber || "";
  const address = chosenAddress.address || "";
  const pincode = chosenAddress.pincode || "";
  const payment = $("payment")?.value || "COD";

  if (!customerName || !phone || !address || !pincode) {
    message("orderMsg", "തിരഞ്ഞെടുത്ത വിലാസത്തിൽ പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ പൂർണ്ണമാക്കുക.", true);
    return;
  }

  const button = $("placeOrder");
  if (button) button.disabled = true;

  try {
    await ensureStoreIsOnline();
    const serviceable = await validateServicePin(pincode);

    if (!serviceable) {
      throw new Error("ഈ PIN Code-ൽ ഇപ്പോൾ Delivery ലഭ്യമല്ല.");
    }

    if (payment === "UPI" && !UPI_MERCHANT_VPA) {
      throw new Error(
        "UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക."
      );
    }

    await loadOffers();
    const offerCalculation = getOfferCalculation();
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
      deliveryInstructions: $("deliveryInstructions")?.value.trim() || "",
      deliveryAddressId: chosenAddress.id,
      deliveryRecipientName: customerName,
      ...(Number.isFinite(Number(chosenAddress.latitude)) && Number.isFinite(Number(chosenAddress.longitude)) ? { latitude: chosenAddress.latitude, longitude: chosenAddress.longitude } : {}),
      payment,
      paymentStatus: payment === "COD" ? "pending_collection" : "pending",
      items: orderItems,
      subtotal: offerCalculation.subtotal,
      discount: offerCalculation.discount,
      appliedOffer: offerCalculation.offer ? {
        id: offerCalculation.offer.id || "",
        name: offerCalculation.offer.name || "",
        type: offerCalculation.offer.type || "",
        value: Number(offerCalculation.offer.value || 0),
        scope: offerCalculation.offer.scope || "all",
        target: offerCalculation.offer.target || ""
      } : null,
      freeDeliveryOffer: offerCalculation.freeDeliveryOffer?.name || "",
      total: offerCalculation.total,
      status: "placed",
      partnerUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const orderRef = await addDoc(collection(db, "orders"), order);

    if (ADMIN_ORDER_PUSH_WORKER_URL && currentUser) {
      currentUser.getIdToken().then(idToken =>
        fetch(ADMIN_ORDER_PUSH_WORKER_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: orderRef.id, idToken })
        })
      ).then(response => {
        if (!response.ok) console.warn("Admin push notification request failed:", response.status);
      }).catch(error => console.warn("Admin push notification request failed:", error));
    }

    cart = [];
    renderCart();

    message("orderMsg", "Order വിജയകരമായി നൽകി. Order ID: " + orderRef.id);

    await loadMyOrders();
  } catch (error) {
    console.error(error);
    message("orderMsg", error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
});

/* MY ORDERS — approved Live Order and compact history */
let activeOrderFilter = "pending";
function orderDate(value) {
  if (!value) return "—";
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(language()==="ml"?"ml-IN":"en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
}
function orderStage(status) {
  const stages=[
    {key:"confirmed",name:"Accepted",art:"🛍️"},
    {key:"preparing",name:"Preparing",art:"👩‍🍳"},
    {key:"picked_up",name:"Picked Up",art:"🛵"},
    {key:"out_for_delivery",name:"On the Way",art:"🏍️"},
    {key:"delivered",name:"Delivered",art:"🏡"}
  ];
  return {stages,index:status==="placed"?-1:stages.findIndex(x=>x.key===status)};
}
function renderLiveOrder(id,order,code) {
  const {stages,index}=orderStage(order.status||"placed");
  const hasGps=Number.isFinite(Number(order.partnerLatitude))&&Number.isFinite(Number(order.partnerLongitude));
  const destination=Number.isFinite(Number(order.latitude))&&Number.isFinite(Number(order.longitude))
    ? Number(order.latitude)+","+Number(order.longitude)
    : [order.address||"",order.pincode||""].filter(Boolean).join(" ");
  const route=hasGps&&destination
    ?"https://www.google.com/maps/dir/?api=1&origin="+encodeURIComponent(order.partnerLatitude+","+order.partnerLongitude)+"&destination="+encodeURIComponent(destination)+"&travelmode=driving":"";
  const timeline=stages.map((s,i)=>`<div class="abi-track-step ${i<=index?"done":""} ${i===index?"current":""}"><div class="abi-track-art">${s.art}</div><div class="abi-track-name">${s.name}</div><div class="abi-track-mark">${i<=index?"✓":"○"}</div></div>`).join("");
  return `<section class="abi-live-order">
    <div class="abi-live-head"><span class="abi-live-dot"></span><strong>LIVE ORDER</strong><small>In progress</small></div>
    <div class="abi-order-otp"><span>ORDER OTP</span><strong>${code?safe(code):"••••"}</strong><small>Keep this code safe until delivery</small></div>
    <div class="abi-live-order-id"><div><small>YOUR ORDER ID</small><strong>#${safe(id)}</strong></div><button type="button" data-view-order="${safe(id)}">View Order</button></div>
    <div class="abi-track-line">${timeline}</div>
    <p class="abi-live-message">${index>=0?stages[index].name:"Waiting for store acceptance"}</p>
    ${route?'<a class="abi-track-driver" href="'+route+'" target="_blank" rel="noopener">📍 Track Driver Live</a>':(["picked_up","out_for_delivery"].includes(order.status)?'<p class="abi-map-note">ഡെലിവറി ബോയിയുടെ GPS ലൊക്കേഷൻ ലഭിക്കുന്നതുവരെ കാത്തിരിക്കുക.</p>':'<p class="abi-map-note">Pickup കഴിഞ്ഞാൽ മാത്രം Driver Tracking ലഭിക്കും.</p>')}
  </section>`;
}
function renderOrderDetails(id,order) {
  const items=(order.items||[]).map(item=>`<div class="abi-detail-item"><span>${safe(productName(item))} × ${Number(item.quantity||0)}</span><strong>${money(Number(item.price||0)*Number(item.quantity||0))}</strong></div>`).join("");
  return `<div class="abi-order-details" data-order-details-panel="${safe(id)}"><div class="abi-detail-title"><strong>Full Order Details</strong><button type="button" data-close-order="${safe(id)}">✕</button></div>
    <p><b>Order ID:</b> #${safe(id)}</p><p><b>Booked:</b> ${safe(orderDate(order.createdAt))}</p>
    <div class="abi-detail-items">${items}</div>
    ${Number(order.discount||0)>0?'<p><b>Subtotal:</b> '+money(order.subtotal??order.total)+'</p><p><b>Offer Discount:</b> −'+money(order.discount)+'</p>':''}
    <div class="abi-detail-total"><span>Total</span><strong>${money(order.total)}</strong></div>
    <p><b>Payment:</b> ${safe(order.payment||"COD")}</p><p><b>Address:</b> ${safe(order.address||"—")}, ${safe(order.pincode||"")}</p>
    ${order.deliveredAt||order.completedAt?'<p><b>Delivered:</b> '+safe(orderDate(order.deliveredAt||order.completedAt))+'</p>':""}</div>`;
}
async function loadMyOrders() {
  const area=$("myOrders");
  if(!area||!currentUser||ordersLoading)return;
  ordersLoading=true;
  try{
    const snap=await getDocs(query(collection(db,"orders"),where("customerUid","==",currentUser.uid)));
    const docs=snap.docs.map(d=>({id:d.id,order:d.data()})).sort((a,b)=>(b.order.createdAt?.toMillis?.()||0)-(a.order.createdAt?.toMillis?.()||0));
    const pending=docs.filter(x=>!["delivered","cancelled","returned"].includes(x.order.status||"placed"));
    const completed=docs.filter(x=>x.order.status==="delivered");
    const cancelled=docs.filter(x=>["cancelled","returned"].includes(x.order.status));
    const list=activeOrderFilter==="completed"?completed:activeOrderFilter==="cancelled"?cancelled:pending;
    let html=`<div class="abi-order-tabs"><button data-order-filter="pending" class="${activeOrderFilter==="pending"?"active":""}">Pending (${pending.length})</button><button data-order-filter="completed" class="${activeOrderFilter==="completed"?"active":""}">Completed (${completed.length})</button><button data-order-filter="cancelled" class="${activeOrderFilter==="cancelled"?"active":""}">Cancelled (${cancelled.length})</button></div>`;
    if(!list.length)html+='<p class="abi-orders-empty">ഈ വിഭാഗത്തിൽ ഓർഡറുകളില്ല.</p>';
    for(const {id,order} of list){
      if(activeOrderFilter==="pending"){
        let code="";
        if(["confirmed","preparing","picked_up","out_for_delivery"].includes(order.status)){
          try{const result=await createCustomerDeliveryCode(id);code=result.code||"";}catch(error){console.warn("Order OTP:",error.message);}
        }
        html+=renderLiveOrder(id,order,code);
      }else{
        const done=order.deliveredAt||order.completedAt;
        html+=`<article class="abi-compact-order"><div><strong>#${safe(id)}</strong><span class="abi-status-pill ${activeOrderFilter}">${activeOrderFilter==="completed"?"Completed":"Cancelled"}</span></div><p>Booked: ${safe(orderDate(order.createdAt))}</p><p>${activeOrderFilter==="completed"?"Delivered: "+safe(orderDate(done)):"Updated: "+safe(orderDate(order.cancelledAt||order.updatedAt))}</p><button type="button" data-view-order="${safe(id)}">View Order</button></article>`;
      }
      html+=renderOrderDetails(id,order);
    }
    html+='<button type="button" class="abi-refresh-orders" data-refresh-orders>Refresh Orders</button>';
    area.innerHTML=html;
    area.querySelectorAll("[data-order-filter]").forEach(x=>x.addEventListener("click",()=>{activeOrderFilter=x.dataset.orderFilter;loadMyOrders();}));
    area.querySelectorAll("[data-view-order]").forEach(x=>x.addEventListener("click",()=>{const p=area.querySelector('[data-order-details-panel="'+CSS.escape(x.dataset.viewOrder)+'"]');if(p)p.classList.toggle("open");}));
    area.querySelectorAll("[data-close-order]").forEach(x=>x.addEventListener("click",()=>{const p=area.querySelector('[data-order-details-panel="'+CSS.escape(x.dataset.closeOrder)+'"]');if(p)p.classList.remove("open");}));
    area.querySelectorAll("[data-refresh-orders]").forEach(x=>x.addEventListener("click",loadMyOrders));
  }catch(error){console.error(error);area.textContent="Orders ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല: "+error.message;}
  finally{ordersLoading=false;}
}

/* ORDER AUTO REFRESH */

setInterval(() => {
  if (currentUser && !document.hidden) {
    loadMyOrders();
  }
}, 30000);

/* INITIAL LOAD */

const appLanguageSelector = $("appLanguage");
if (appLanguageSelector) {
  appLanguageSelector.value = language();
}

if ($("phone")) {
  $("phone").value = currentUser?.phoneNumber || $("phone").value;
}

renderCart();
loadProducts();
loadCategories();
loadOffers();
refreshStoreAvailability();
addEventListener("hashchange", refreshStoreAvailability);

// Keep the customer catalogue in sync when the owner adds or edits products.
let catalogueRefreshBusy = false;
async function refreshCustomerCatalogue() {
  if (catalogueRefreshBusy || document.hidden) return;
  catalogueRefreshBusy = true;
  try {
    await Promise.all([loadProducts(), loadCategories()]);
  } finally {
    catalogueRefreshBusy = false;
  }
}
addEventListener("pageshow", refreshCustomerCatalogue);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshCustomerCatalogue();
});
setInterval(refreshCustomerCatalogue, 30000);
setInterval(refreshStoreAvailability, 60000);

document.documentElement.lang = language();
