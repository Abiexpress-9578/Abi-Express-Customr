
import { app } from "./firebase.js";
import {
  auth, db, OWNER_UID,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  linkWithPhoneNumber,
  signOut,
  collection, addDoc, getDocs, getDoc, doc, updateDoc,
  deleteDoc, setDoc, serverTimestamp, onSnapshot
} from "./common.js";

const CLOUDINARY_CLOUD = "fpceyhyj";
const CLOUDINARY_PRESET = "abi_express_products";

const ADMIN_FCM_VAPID_KEY = "BIiQg0uWjn-BMi87t_Zq7WnYqDWcOKY480eV-nNRhXzswz3oguk0PS33VyLvTwGPtgKFhkUFA_fDoyYBtoHSdn0";

const TRANSLATION_WORKER_URL =
  "https://abi-express-translation.abiexpressfreshdelivery.workers.dev";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let editingProductId = null;
let editingCategoryId = null;
let recaptchaVerifier = null;
let otpConfirmation = null;
let cachedProducts = [];
let cachedCategories = [];
let cachedOffers = [];
let cachedOrders = [];
let cachedDeliveryStaff = [];
let activeOrderFilter = "pending";
let stopOrdersListener = null;
let orderAlertTimer = null;
let orderAlertAudio = null;
let orderAlertActive = false;
let knownOrderIds = new Set();

const escapeHTML = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#039;"
  })[char]);

const money = (value) => "₹" + Number(value || 0).toFixed(2);

function message(id, text, error = false) {
  const element = $(id);
  if (!element) return;
  element.textContent = text;
  element.style.color = error ? "#c62828" : "#087832";
}

function requireOwner() {
  if (!currentUser || currentUser.uid !== OWNER_UID) {
    throw new Error("ഈ അക്കൗണ്ടിന് Owner Admin പ്രവേശനം അനുവദിച്ചിട്ടില്ല.");
  }
}

function setLoginMessage(text, error = false) {
  message("authMsg", text, error);
}

async function enableAdminPushNotifications() {
  const status = $("adminNotificationMsg");
  const button = $("enableAdminNotifications");
  try {
    requireOwner();
    if (!("serviceWorker" in navigator) || !("Notification" in window)) {
      throw new Error("ഈ ബ്രൗസറിൽ Push Notification പിന്തുണ ലഭ്യമല്ല.");
    }
    if (!ADMIN_FCM_VAPID_KEY) {
      throw new Error("Firebase Web Push VAPID Key ചേർത്തിട്ടില്ല. Firebase Cloud Messaging ക്രമീകരണം പൂർത്തിയാക്കണം.");
    }
    if (status) status.textContent = "Notification permission പരിശോധിക്കുന്നു...";
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      throw new Error("Notification permission അനുവദിച്ചിട്ടില്ല.");
    }
    const [{ getMessaging, getToken, isSupported }, registration] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging.js"),
      navigator.serviceWorker.register("./firebase-messaging-sw.js", { scope: "./" })
    ]);
    if (!(await isSupported())) throw new Error("ഈ device-ൽ Firebase Push പിന്തുണ ലഭ്യമല്ല.");
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: ADMIN_FCM_VAPID_KEY,
      serviceWorkerRegistration: registration
    });
    if (!token) throw new Error("FCM registration token ലഭിച്ചില്ല.");
    await setDoc(doc(db, "adminPushTokens", currentUser.uid), {
      token,
      ownerUid: currentUser.uid,
      platform: "web",
      updatedAt: serverTimestamp()
    }, { merge: true });
    if (status) status.textContent = "ഈ ഫോണിൽ Admin Push Notification പ്രവർത്തനക്ഷമമാക്കി.";
    if (button) button.textContent = "✓ Notifications Enabled";
  } catch (error) {
    console.error("Admin push setup:", error);
    if (status) {
      status.textContent = error.message || "Notification setup പരാജയപ്പെട്ടു.";
      status.style.color = "#c62828";
    }
  }
}

/* AUTOMATIC MULTILINGUAL TRANSLATION */

async function translateProductName(name) {
  requireOwner();

  if (!currentUser) {
    throw new Error("Owner Login ആവശ്യമാണ്.");
  }

  const idToken = await currentUser.getIdToken();

  const response = await fetch(TRANSLATION_WORKER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + idToken
    },
    body: JSON.stringify({ name })
  });

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error("Translation Worker-ൽ നിന്ന് ശരിയായ മറുപടി ലഭിച്ചില്ല.");
  }

  if (!response.ok || !result.success) {
    throw new Error(
      result.message || "Product Translation പരാജയപ്പെട്ടു."
    );
  }

  const nameMl = String(result.nameMl || "").trim();
  const nameTa = String(result.nameTa || "").trim();
  const nameEn = String(result.nameEn || "").trim();

  if (!nameMl || !nameTa || !nameEn) {
    throw new Error("മൂന്ന് ഭാഷകളിലെയും Translation ലഭിച്ചില്ല. വീണ്ടും ശ്രമിക്കുക.");
  }

  return { nameMl, nameTa, nameEn };
}

/* PRODUCT SEARCH DICTIONARY */

function normalizeProductName(value) {
  return String(value || "")
    .normalize("NFC")
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

const PRODUCT_DICTIONARY = [
  { en:"tomato", ml:"തക്കാളി", ta:"தக்காளி", aliases:["tomatoes"] },
  { en:"onion", ml:"സവാള", ta:"வெங்காயம்", aliases:["ഉള്ളി"] },
  { en:"potato", ml:"ഉരുളക്കിഴങ്ങ്", ta:"உருளைக்கிழங்கு", aliases:["കിഴങ്ങ്"] },
  { en:"carrot", ml:"കാരറ്റ്", ta:"கேரட்", aliases:[] },
  { en:"cabbage", ml:"കാബേജ്", ta:"முட்டைக்கோஸ்", aliases:[] },
  { en:"cauliflower", ml:"കോളിഫ്ലവർ", ta:"காலிஃபிளவர்", aliases:["காலிபிளவர்"] },
  { en:"brinjal", ml:"വഴുതന", ta:"கத்தரிக்காய்", aliases:["eggplant","aubergine"] },
  { en:"cucumber", ml:"വെള്ളരിക്ക", ta:"வெள்ளரிக்காய்", aliases:[] },
  { en:"green chilli", ml:"പച്ചമുളക്", ta:"பச்சை மிளகாய்", aliases:["green chili","chilli"] },
  { en:"beans", ml:"ബീൻസ്", ta:"பீன்ஸ்", aliases:["bean"] },
  { en:"beetroot", ml:"ബീറ്റ്റൂട്ട്", ta:"பீட்ரூட்", aliases:["beet"] },
  { en:"garlic", ml:"വെളുത്തുള്ളി", ta:"பூண்டு", aliases:[] },
  { en:"ginger", ml:"ഇഞ്ചി", ta:"இஞ்சி", aliases:[] },
  { en:"lemon", ml:"നാരങ്ങ", ta:"எலுமிச்சை", aliases:["lime"] },
  { en:"coconut", ml:"തേങ്ങ", ta:"தேங்காய்", aliases:[] },
  { en:"banana", ml:"വാഴപ്പഴം", ta:"வாழைப்பழம்", aliases:["plantain"] },
  { en:"apple", ml:"ആപ്പിൾ", ta:"ஆப்பிள்", aliases:[] },
  { en:"orange", ml:"ഓറഞ്ച്", ta:"ஆரஞ்சு", aliases:[] },
  { en:"mango", ml:"മാങ്ങ", ta:"மாம்பழம்", aliases:[] },
  { en:"grapes", ml:"മുന്തിരി", ta:"திராட்சை", aliases:["grape"] },
  { en:"watermelon", ml:"തണ്ണിമത്തൻ", ta:"தர்பூசணி", aliases:[] },
  { en:"papaya", ml:"പപ്പായ", ta:"பப்பாளி", aliases:[] },
  { en:"pineapple", ml:"കൈതച്ചക്ക", ta:"அன்னாசி", aliases:[] },
  { en:"spinach", ml:"ചീര", ta:"கீரை", aliases:["greens","keerai"] },
  { en:"coriander", ml:"മല്ലിയില", ta:"கொத்தமல்லி", aliases:["coriander leaves"] },
  { en:"curry leaves", ml:"കറിവേപ്പില", ta:"கறிவேப்பிலை", aliases:["curry leaf"] },
  { en:"okra", ml:"വെണ്ടയ്ക്ക", ta:"வெண்டைக்காய்", aliases:["lady finger","ladies finger"] },
  { en:"drumstick", ml:"മുരിങ്ങക്കായ", ta:"முருங்கைக்காய்", aliases:[] },
  { en:"radish", ml:"മുള്ളങ്കി", ta:"முள்ளங்கி", aliases:[] },
  { en:"pumpkin", ml:"മത്തങ്ങ", ta:"பூசணிக்காய்", aliases:[] },
  { en:"capsicum", ml:"ക്യാപ്സിക്കം", ta:"குடைமிளகாய்", aliases:["bell pepper"] },
  { en:"peas", ml:"പട്ടാണി", ta:"பட்டாணி", aliases:["green peas"] },
  { en:"rice", ml:"അരി", ta:"அரிசி", aliases:["raw rice"] },
  { en:"wheat flour", ml:"ഗോതമ്പ് പൊടി", ta:"கோதுமை மாவு", aliases:["atta"] },
  { en:"sugar", ml:"പഞ്ചസാര", ta:"சர்க்கரை", aliases:[] },
  { en:"salt", ml:"ഉപ്പ്", ta:"உப்பு", aliases:[] },
  { en:"milk", ml:"പാൽ", ta:"பால்", aliases:[] },
  { en:"curd", ml:"തൈര്", ta:"தயிர்", aliases:["yogurt","yoghurt"] },
  { en:"butter", ml:"വെണ്ണ", ta:"வெண்ணெய்", aliases:[] },
  { en:"bread", ml:"ബ്രെഡ്", ta:"ரொட்டி", aliases:[] },
  { en:"egg", ml:"മുട്ട", ta:"முட்டை", aliases:["eggs"] },
  { en:"fish", ml:"മീൻ", ta:"மீன்", aliases:[] },
  { en:"chicken", ml:"കോഴിയിറച്ചി", ta:"கோழி இறைச்சி", aliases:["chicken meat"] },
  { en:"coconut oil", ml:"വെളിച്ചെണ്ണ", ta:"தேங்காய் எண்ணெய்", aliases:[] },
  { en:"tea", ml:"ചായ", ta:"தேநீர்", aliases:[] },
  { en:"coffee", ml:"കാപ്പി", ta:"காபி", aliases:[] },
  { en:"water", ml:"വെള്ളം", ta:"தண்ணீர்", aliases:[] },
  { en:"soap", ml:"സോപ്പ്", ta:"சோப்பு", aliases:[] },
  { en:"detergent", ml:"ഡിറ്റർജന്റ്", ta:"சலவைத் தூள்", aliases:["washing powder"] }
];

function findProductTranslation(name) {
  const searchName = normalizeProductName(name);

  return PRODUCT_DICTIONARY.find((item) => {
    const terms = [
      item.en, item.ml, item.ta,
      ...(item.aliases || [])
    ];

    return terms.some((term) =>
      normalizeProductName(term) === searchName
    );
  });
}

function buildProductSearchData(name, translatedNames, oldProduct = {}) {
  const dictionaryItem = findProductTranslation(name);

  const aliases = [
    ...(dictionaryItem?.aliases || []),
    ...(oldProduct.aliases || [])
  ];

  const allTerms = [
    name,
    translatedNames.nameEn,
    translatedNames.nameMl,
    translatedNames.nameTa,
    ...(dictionaryItem ? [
      dictionaryItem.en,
      dictionaryItem.ml,
      dictionaryItem.ta
    ] : []),
    ...aliases,
    ...(oldProduct.searchTerms || [])
  ];

  return {
    nameEn: translatedNames.nameEn,
    nameMl: translatedNames.nameMl,
    nameTa: translatedNames.nameTa,
    aliases: [...new Set(aliases)],
    searchTerms: [...new Set(allTerms.filter(Boolean))],
    searchLanguageSupport: true
  };
}

/* OWNER PHONE OTP LOGIN */

function ensurePhoneLoginUI() {
  const login = $("adminLogin");
  if (!login || $("adminPhoneLogin")) return;

  const box = document.createElement("div");
  box.id = "adminPhoneLogin";
  box.innerHTML = `
    <hr>
    <h3>📱 Owner Phone OTP Login</h3>
    <p>ആദ്യം Owner Email Login ഉപയോഗിച്ച് ഫോൺ നമ്പർ Link ചെയ്യുക.</p>
    <label>Owner Mobile Number</label>
    <input id="ownerPhone" type="tel" placeholder="+919876543210">
    <button id="linkOwnerPhone" type="button">Link Phone to Owner Account</button>
    <hr>
    <label>Linked Owner Phone Number</label>
    <input id="adminOtpPhone" type="tel" placeholder="+919876543210">
    <button id="sendAdminOtp" type="button">Send Login OTP</button>
    <div id="adminOtpArea" hidden>
      <label>6 Digit OTP</label>
      <input id="adminOtpCode" type="text" inputmode="numeric" maxlength="6">
      <button id="verifyAdminOtp" type="button">Verify OTP & Login</button>
    </div>
    <div id="adminRecaptcha"></div>
    <p id="phoneAuthMsg"></p>
  `;
  login.appendChild(box);

  $("linkOwnerPhone").addEventListener("click", linkOwnerPhone);
  $("sendAdminOtp").addEventListener("click", sendOwnerOtp);
  $("verifyAdminOtp").addEventListener("click", verifyOwnerOtp);
}

function phoneMessage(text, error = false) {
  message("phoneAuthMsg", text, error);
}

function normalizePhone(value) {
  let phone = String(value || "").replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(phone)) phone = "+91" + phone;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error("ശരിയായ country code ഉൾപ്പെട്ട മൊബൈൽ നമ്പർ നൽകുക.");
  }
  return phone;
}

async function createRecaptcha() {
  if (recaptchaVerifier) {
    try { await recaptchaVerifier.clear(); } catch (_) {}
    recaptchaVerifier = null;
  }

  if ($("adminRecaptcha")) $("adminRecaptcha").innerHTML = "";

  const { RecaptchaVerifier } = await import(
    "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js"
  );

  recaptchaVerifier = new RecaptchaVerifier(auth, "adminRecaptcha", {
    size: "normal",
    callback: () => phoneMessage("Verification complete."),
    "expired-callback": () => phoneMessage("reCAPTCHA കാലഹരണപ്പെട്ടു.", true)
  });

  await recaptchaVerifier.render();
  return recaptchaVerifier;
}

async function linkOwnerPhone() {
  try {
    const email = $("email")?.value.trim();
    const password = $("password")?.value;
    if (!email || !password) throw new Error("Owner Email, Password നൽകുക.");

    const phone = normalizePhone($("ownerPhone")?.value);
    phoneMessage("Owner അക്കൗണ്ട് പരിശോധിക്കുന്നു...");

    let user = auth.currentUser;
    if (!user || user.uid !== OWNER_UID) {
      user = (await signInWithEmailAndPassword(auth, email, password)).user;
    }

    if (user.uid !== OWNER_UID) {
      await signOut(auth);
      throw new Error("ഇത് അംഗീകൃത Owner അക്കൗണ്ട് അല്ല.");
    }
    if (user.phoneNumber === phone) {
      phoneMessage("ഈ ഫോൺ നമ്പർ ഇതിനകം Link ചെയ്തിട്ടുണ്ട്.");
      return;
    }
    if (user.phoneNumber) {
      throw new Error("മറ്റൊരു ഫോൺ നമ്പർ ഇതിനകം Link ചെയ്തിട്ടുണ്ട്.");
    }

    otpConfirmation = await linkWithPhoneNumber(user, phone, await createRecaptcha());
    $("adminOtpArea").hidden = false;
    phoneMessage("OTP അയച്ചു. 6 അക്ക OTP നൽകുക.");
  } catch (error) {
    phoneMessage(error.message, true);
  }
}

async function sendOwnerOtp() {
  try {
    const phone = normalizePhone($("adminOtpPhone")?.value);
    phoneMessage("OTP അയക്കുന്നു...");
    otpConfirmation = await signInWithPhoneNumber(auth, phone, await createRecaptcha());
    $("adminOtpArea").hidden = false;
    phoneMessage("OTP അയച്ചു. 6 അക്ക OTP നൽകുക.");
  } catch (error) {
    phoneMessage(error.message, true);
  }
}

async function verifyOwnerOtp() {
  try {
    const code = $("adminOtpCode")?.value.trim();
    if (!otpConfirmation || !/^\d{6}$/.test(code || "")) {
      throw new Error("ശരിയായ 6 അക്ക OTP നൽകുക.");
    }
    const result = await otpConfirmation.confirm(code);
    if (result.user.uid !== OWNER_UID) {
      await signOut(auth);
      throw new Error("ഈ ഫോൺ നമ്പർ Owner അക്കൗണ്ടുമായി ബന്ധിപ്പിച്ചിട്ടില്ല.");
    }
    phoneMessage("Owner Phone Login വിജയിച്ചു.");
  } catch (error) {
    phoneMessage(error.message, true);
  }
}

/* PRODUCT IMAGE UPLOAD */

async function uploadProductPhoto(file, folder = "products") {
  if (!file) return "";
  if (!file.type.startsWith("image/")) throw new Error("Image file മാത്രം തിരഞ്ഞെടുക്കുക.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Photo 5 MB-ൽ താഴെയായിരിക്കണം.");

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_PRESET);
  formData.append("folder", "abi-express/" + folder);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`,
    { method: "POST", body: formData }
  );
  const data = await response.json();
  if (!response.ok || !data.secure_url) {
    throw new Error(data.error?.message || "Photo Upload പരാജയപ്പെട്ടു.");
  }
  return data.secure_url;
}

function setupImagePreview() {
  $("categoryImageFile")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    const preview = $("categoryImagePreview");
    if (!file || !preview) return;
    if (!file.type.startsWith("image/")) { message("categoryMsg", "Image file മാത്രം തിരഞ്ഞെടുക്കുക.", true); return; }
    const url = URL.createObjectURL(file);
    preview.innerHTML = `<img src="${url}" alt="Category preview" style="width:110px;height:90px;object-fit:cover;border-radius:12px">`;
  });
  $("pImageFile")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    const preview = $("imagePreview");
    if (!file || !preview) return;
    if (!file.type.startsWith("image/")) {
      message("productMsg", "Image file മാത്രം തിരഞ്ഞെടുക്കുക.", true);
      return;
    }
    const url = URL.createObjectURL(file);
    preview.innerHTML = `<img src="${url}" alt="Product preview"
      style="width:100%;max-height:190px;object-fit:contain">`;
  });
  $("offerImageFile")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    const preview = $("offerImagePreview");
    if (!preview) return;
    if (!file) {
      preview.textContent = "Offer photo preview";
      return;
    }
    if (!file.type.startsWith("image/")) {
      message("offerMsg", "Image file മാത്രം തിരഞ്ഞെടുക്കുക.", true);
      event.target.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    preview.innerHTML = `<img src="${url}" alt="Offer preview">`;
  });
}

/* PRODUCT MANAGEMENT */

async function loadProducts() {
  requireOwner();
  const snapshot = await getDocs(collection(db, "products"));
  cachedProducts = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderProducts();
  updateCategoryOptions();
  updateOfferTargetOptions();
}

function renderProducts() {
  const container = $("adminProducts");
  if (!container) return;

  // Show All Products first, followed by every category created by the owner.
  // Do not create an "Other Products" group; unmatched legacy products remain
  // visible in All Products without being assigned to a false category.
  const categoryGroups = cachedCategories.map(category => {
    const categoryId = String(category.id || "");
    const categoryName = String(category.name || "").trim().toLocaleLowerCase();
    const items = cachedProducts.filter(product => {
      const productCategoryId = String(product.categoryId || product.categoryRef || "");
      const productCategoryName = String(
        product.category || product.categoryName || product.categoryEn || ""
      ).trim().toLocaleLowerCase();
      return (categoryId && productCategoryId === categoryId) ||
        (categoryName && productCategoryName === categoryName);
    });

    return {
      id: category.id,
      name: category.name || "Category",
      image: category.image || "",
      icon: category.icon || "📦",
      items
    };
  });

  const groups = [
    { id: "all-products", name: "All Products", icon: "🛍️", items: cachedProducts },
    ...categoryGroups
  ];

  if (!cachedProducts.length && !cachedCategories.length) {
    container.innerHTML = "<p>ഇതുവരെ Products അല്ലെങ്കിൽ Categories ചേർത്തിട്ടില്ല.</p>";
    return;
  }

  container.innerHTML = groups.map((group, index) => `
    <section class="admin-category-group ${index === 0 ? "admin-all-products-group" : ""}">
      <button type="button" class="admin-category-heading" data-cat-toggle="${escapeHTML(group.id)}" aria-expanded="false">
        <span>${group.image ? `<img src="${escapeHTML(group.image)}" alt="" class="admin-category-thumb">` : group.icon} ${escapeHTML(group.name)}</span>
        <span>${group.items.length} Products　⌄</span>
      </button>
      <div class="admin-category-products" data-cat-panel="${escapeHTML(group.id)}" hidden>
        ${group.items.length ? group.items.map(product => `<article class="item-card admin-product-card">
          ${product.image ? `<img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}" class="admin-product-thumb">` : ""}
          <h3>${escapeHTML(product.name)}</h3>
          <p>₹${Number(product.price || 0).toFixed(2)} / ${escapeHTML(product.unit || "")}</p>
          <p>Admin Stock: ${escapeHTML(product.stock ?? 0)} | <strong>${product.active === false ? "Out of Stock" : "In Stock"}</strong></p>
          <button data-edit-product="${escapeHTML(product.id)}">Edit</button>
          <button class="secondary" data-toggle-product="${escapeHTML(product.id)}">${product.active === false ? "Set In Stock" : "Set Out of Stock"}</button>
          <button class="danger" data-delete-product="${escapeHTML(product.id)}">Delete</button>
        </article>`).join("") : "<p class='muted'>ഈ കാറ്റഗറിയിൽ ഇതുവരെ Products ചേർത്തിട്ടില്ല.</p>"}
      </div>
    </section>
  `).join("");
}

function updateCategoryOptions() {
  const select = $("pCategory");
  if (!select) return;
  const previous = select.value;
  const active = cachedCategories.filter(c => c.active !== false);
  select.innerHTML = '<option value="">Choose a category</option>' +
    active.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`).join("");
  if (active.some(c => c.id === previous)) select.value = previous;
}

async function saveProduct() {
  try {
    requireOwner();

    const name = $("pName")?.value.trim();
    const categoryId = $("pCategory")?.value || "";
    const selectedCategory = cachedCategories.find(c => c.id === categoryId);
    const category = selectedCategory?.name || "";
    const price = Number($("pPrice")?.value);
    const stock = Number($("pStock")?.value);
    const unit = $("pUnit")?.value.trim();

    if (!name || !categoryId || !category || !unit) {
      throw new Error("Product Name, Category, Unit നൽകുക.");
    }

    if (!Number.isFinite(price) || price < 0 ||
        !Number.isFinite(stock) || stock < 0) {
      throw new Error("ശരിയായ Price, Stock നൽകുക.");
    }

    message("productMsg", "Product പേരുകൾ മൂന്ന് ഭാഷകളിലേക്ക് വിവർത്തനം ചെയ്യുന്നു...");

    const translatedNames = await translateProductName(name);

    let image = $("pImage")?.value.trim() || "";
    const file = $("pImageFile")?.files?.[0];

    if (file) {
      message("productMsg", "Product Photo Upload ചെയ്യുന്നു...");
      image = await uploadProductPhoto(file);
    }
    if (!image) throw new Error("ഓരോ Product-നും ഒരു Photo ചേർക്കണം.");

    const oldProduct = editingProductId
      ? cachedProducts.find((item) => item.id === editingProductId) || {}
      : {};

    const multilingualSearch = buildProductSearchData(
      name,
      translatedNames,
      oldProduct
    );

    const product = {
      name,
      category,
      categoryId,
      price,
      stock,
      unit,
      image,
      ...multilingualSearch,
      active: oldProduct.active === false ? false : true,
      updatedAt: serverTimestamp()
    };

    if (editingProductId) {
      await updateDoc(doc(db, "products", editingProductId), product);
      editingProductId = null;
      message("productMsg", "Product Update ചെയ്തു. മലയാളം, தமிழ், English പേരുകൾ സേവ് ചെയ്തു.");
    } else {
      product.createdAt = serverTimestamp();
      await addDoc(collection(db, "products"), product);
      message("productMsg", "പുതിയ Product ചേർത്തു. മൂന്ന് ഭാഷകളിലെയും പേരുകൾ സേവ് ചെയ്തു.");
    }

    [
      "pName", "pCategory", "pPrice", "pStock",
      "pUnit", "pImage", "pImageFile"
    ].forEach((id) => {
      if ($(id)) $(id).value = "";
    });

    if ($("imagePreview")) $("imagePreview").innerHTML = "";

    await loadProducts();

  } catch (error) {
    message("productMsg", error.message, true);
  }
}

function editProduct(id) {
  const p = cachedProducts.find((item) => item.id === id);
  if (!p) return;
  editingProductId = id;
  $("pName").value = p.name || "";
  $("pCategory").value = p.categoryId || cachedCategories.find(c => c.name === p.category)?.id || "";
  $("pPrice").value = p.price ?? "";
  $("pStock").value = p.stock ?? "";
  $("pUnit").value = p.unit || "";
  $("pImage").value = p.image || "";

  if ($("imagePreview")) {
    $("imagePreview").innerHTML = p.image
      ? `<img src="${escapeHTML(p.image)}" alt="Product"
          style="width:100%;max-height:190px;object-fit:contain">`
      : "";
  }

  $("adminProductsSection")?.scrollIntoView({ behavior: "smooth" });
}

async function toggleProduct(id) {
  try {
    requireOwner();
    const p = cachedProducts.find((item) => item.id === id);
    if (!p) return;
    await updateDoc(doc(db, "products", id), {
      active: p.active === false, updatedAt: serverTimestamp()
    });
    await loadProducts();
  } catch (error) {
    message("productMsg", error.message, true);
  }
}

async function deleteProduct(id) {
  if (!confirm("ഈ Product Delete ചെയ്യണോ?")) return;
  try {
    requireOwner();
    await deleteDoc(doc(db, "products", id));
    await loadProducts();
    message("productMsg", "Product Delete ചെയ്തു.");
  } catch (error) {
    message("productMsg", error.message, true);
  }
}

/* CATEGORY MANAGEMENT */

async function loadCategories() {
  requireOwner();
  const snapshot = await getDocs(collection(db, "categories"));
  cachedCategories = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderCategories();
  updateCategoryOptions();
  updateOfferTargetOptions();
  // Products may have loaded before categories during parallel dashboard loading.
  // Re-render now so every product is grouped under its category.
  renderProducts();
}

function renderCategories() {
  const container = $("adminCategories");
  if (!container) return;
  if (!cachedCategories.length) {
    container.innerHTML = "<p>Categories ഒന്നും ചേർത്തിട്ടില്ല.</p>";
    return;
  }

  container.innerHTML = cachedCategories.map((c) => `
    <div class="item-card">
      ${c.image ? `<img src="${escapeHTML(c.image)}" alt="${escapeHTML(c.name)}" style="width:76px;height:76px;object-fit:cover;border-radius:12px">` : ""}
      <strong>${escapeHTML(c.icon || "📦")} ${escapeHTML(c.name)}</strong>
      <p>${c.active === false ? "Inactive" : "Active"}</p>
      <button data-edit-category="${escapeHTML(c.id)}">Edit</button>
      <button data-toggle-category="${escapeHTML(c.id)}">
        ${c.active === false ? "Activate" : "Deactivate"}
      </button>
      <button class="danger" data-delete-category="${escapeHTML(c.id)}">Delete</button>
    </div>
  `).join("");
}

async function addCategory() {
  try {
    requireOwner();
    const name = $("categoryName")?.value.trim();
    const icon = $("categoryIcon")?.value.trim() || "📦";
    const imageUrl = $("categoryImageUrl")?.value.trim() || "";
    const file = $("categoryImageFile")?.files?.[0];
    if (!name) throw new Error("Category Name നൽകുക.");

    if (cachedCategories.some((c) =>
      c.id !== editingCategoryId && c.name?.toLowerCase() === name.toLowerCase()
    )) {
      throw new Error("ഈ Category ഇതിനകം നിലവിലുണ്ട്.");
    }

    const oldCategory = editingCategoryId
      ? cachedCategories.find(c => c.id === editingCategoryId) || {}
      : {};
    let image = imageUrl || oldCategory.image || "";
    if (file) {
      message("categoryMsg", "Category Photo Upload ചെയ്യുന്നു...");
      image = await uploadProductPhoto(file, "categories");
    }
    if (!image) throw new Error("ഈ Category-യ്ക്ക് ഒരു Photo തിരഞ്ഞെടുക്കുക.");

    if (editingCategoryId) {
      await updateDoc(doc(db, "categories", editingCategoryId), {
        name, icon, image, updatedAt: serverTimestamp()
      });
      editingCategoryId = null;
      $("addCategory").textContent = "Add Category";
      message("categoryMsg", "Category Update ചെയ്തു.");
    } else {
      await addDoc(collection(db, "categories"), {
        name, icon, image, active: true, createdAt: serverTimestamp()
      });
      message("categoryMsg", "Category ചിത്രത്തോടുകൂടി ചേർത്തു.");
    }

    $("categoryName").value = "";
    $("categoryIcon").value = "";
    if ($("categoryImageUrl")) $("categoryImageUrl").value = "";
    if ($("categoryImageFile")) $("categoryImageFile").value = "";
    if ($("categoryImagePreview")) $("categoryImagePreview").innerHTML = "";
    await loadCategories();
    await loadProducts();
  } catch (error) {
    message("categoryMsg", error.message, true);
  }
}

function editCategory(id) {
  const category = cachedCategories.find(c => c.id === id);
  if (!category) return;
  editingCategoryId = id;
  $("categoryName").value = category.name || "";
  $("categoryIcon").value = category.icon || "";
  if ($("categoryImageUrl")) $("categoryImageUrl").value = category.image || "";
  if ($("categoryImagePreview")) {
    $("categoryImagePreview").innerHTML = category.image
      ? `<img src="${escapeHTML(category.image)}" alt="Category photo" style="width:110px;height:90px;object-fit:cover;border-radius:12px">`
      : "Choose a category photo.";
  }
  $("addCategory").textContent = "Update Category";
  $("categoryName").scrollIntoView({ behavior: "smooth", block: "center" });
}

async function toggleCategory(id) {
  try {
    requireOwner();
    const c = cachedCategories.find((item) => item.id === id);
    if (!c) return;
    await updateDoc(doc(db, "categories", id), {
      active: c.active === false, updatedAt: serverTimestamp()
    });
    await loadCategories();
  } catch (error) {
    message("categoryMsg", error.message, true);
  }
}

async function deleteCategory(id) {
  if (!confirm("ഈ Category Delete ചെയ്യണോ?")) return;
  try {
    requireOwner();
    await deleteDoc(doc(db, "categories", id));
    await loadCategories();
    message("categoryMsg", "Category Delete ചെയ്തു.");
  } catch (error) {
    message("categoryMsg", error.message, true);
  }
}

/* OFFER MANAGEMENT */

function updateOfferValueUI() {
  const type = $("offerType")?.value || "percentage";
  const suffix = $("offerValueSuffix");
  const input = $("offerValue");
  const hint = $("offerValueHint");
  if (suffix) suffix.hidden = type !== "percentage";
  if (input) {
    input.max = type === "percentage" ? "100" : "";
    input.step = type === "percentage" ? "1" : "0.01";
    input.placeholder = type === "percentage" ? "ഉദാ: 20" : type === "fixed" ? "ഉദാ: 20" : "ആവശ്യമില്ല";
    if (type === "free_delivery") input.value = "0";
  }
  if (hint) hint.textContent = type === "percentage"
    ? "ഇവിടെ 20 എന്ന് നൽകിയാൽ 20% വിലക്കുറവാണ്."
    : type === "fixed"
      ? "ഇവിടെ 20 എന്ന് നൽകിയാൽ ₹20 കുറയും."
      : "Free Delivery ഓഫറിന് Offer Value ആവശ്യമില്ല.";
}

function updateOfferTargetOptions() {
  const scope = $("offerScope")?.value || "all";
  const group = $("offerTargetGroup");
  const select = $("offerTarget");
  if (!group || !select) return;
  group.hidden = scope === "all";
  if (scope === "all") {
    select.innerHTML = '<option value="">എല്ലാ ഉൽപ്പന്നങ്ങൾക്കും</option>';
    return;
  }
  const previous = select.value;
  const options = scope === "category"
    ? cachedCategories.filter(item => item.active !== false).map(item => ({ id:item.id, name:item.name || item.nameEn || "Category" }))
    : cachedProducts.filter(item => item.active !== false && item.isActive !== false).map(item => ({ id:item.id, name:item.name || item.nameEn || item.nameMl || "Product" }));
  select.innerHTML = '<option value="">തിരഞ്ഞെടുക്കുക</option>' +
    options.map(item => '<option value="' + escapeHTML(item.id) + '" data-name="' + escapeHTML(item.name) + '">' + escapeHTML(item.name) + '</option>').join("");
  if (options.some(item => item.id === previous)) select.value = previous;
  if (!options.length) select.innerHTML = '<option value="">ആദ്യം ' + (scope === "category" ? "Category" : "Product") + ' ചേർക്കുക.</option>';
}

async function loadOffers() {
  requireOwner();
  const snapshot = await getDocs(collection(db, "offers"));
  cachedOffers = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderOffers();
}

function renderOffers() {
  const container = $("adminOffers");
  if (!container) return;
  if (!cachedOffers.length) {
    container.innerHTML = "<p>Offers ഒന്നും നിലവിലില്ല.</p>";
    return;
  }

  container.innerHTML = cachedOffers.map((o) => `
    <div class="item-card">
      ${o.image ? `<img src="${escapeHTML(o.image)}" alt="Offer photo" style="display:block;width:100%;max-width:320px;height:105px;object-fit:cover;border-radius:10px;margin-bottom:10px">` : ""}
      <h3>${escapeHTML(o.name)}</h3>
      <p>Type: ${escapeHTML(o.type || "-")}</p>
      <p>Value: ${escapeHTML(o.value ?? 0)}${o.type === "percentage" ? "%" : o.type === "fixed" ? " ₹" : ""}</p>
      <p>Applies to: ${escapeHTML(o.scope || "all")}</p>
      <p>Target: ${escapeHTML(o.targetName || o.target || "-")}</p>
      <p>Minimum Order Value: ₹${escapeHTML(o.minimumOrderValue ?? 0)}</p>
      <p>Status: ${o.active ? "Active" : "Inactive"}</p>
      <button data-toggle-offer="${escapeHTML(o.id)}">${o.active ? "Deactivate" : "Activate"}</button>
      <button class="danger" data-delete-offer="${escapeHTML(o.id)}">Delete</button>
    </div>
  `).join("");
}

async function saveOffer() {
  try {
    requireOwner();
    const name = $("offerName")?.value.trim();
    const type = $("offerType")?.value;
    const value = Number($("offerValue")?.value || 0);
    const scope = $("offerScope")?.value || "all";
    const target = scope === "all" ? "" : ($("offerTarget")?.value || "");
    const targetName = scope === "all" ? "" : ($("offerTarget")?.selectedOptions?.[0]?.dataset?.name || "");
    const start = $("offerStart")?.value || "";
    const end = $("offerEnd")?.value || "";
    const minimumOrderValue = Number($("offerMinimumOrderValue")?.value || 0);
    const active = $("offerActive")?.checked === true;
    const offerPhoto = $("offerImageFile")?.files?.[0];

    if (!name) throw new Error("Offer Name നൽകുക.");
    if (!Number.isFinite(value) || value < 0) throw new Error("ശരിയായ Offer Value നൽകുക.");
    if (type === "percentage" && (value <= 0 || value > 100)) throw new Error("Percentage Discount 1 മുതൽ 100 വരെ നൽകുക.");
    if (type === "fixed" && value <= 0) throw new Error("Fixed Discount തുക നൽകുക.");
    if (!Number.isFinite(minimumOrderValue) || minimumOrderValue < 0) throw new Error("ശരിയായ Minimum Order Value നൽകുക.");
    if (scope !== "all" && !target) throw new Error("Target Category / Product തിരഞ്ഞെടുക്കുക.");
    if (start && end && new Date(end) <= new Date(start)) {
      throw new Error("End Date, Start Date-ന് ശേഷമായിരിക്കണം.");
    }

    let image = "";
    if (offerPhoto) {
      if (offerPhoto.size > 5 * 1024 * 1024) {
        throw new Error("Offer Photo 5 MB-ൽ താഴെയായിരിക്കണം.");
      }
      message("offerMsg", "Offer Photo Upload ചെയ്യുന്നു...");
      image = await uploadProductPhoto(offerPhoto, "offers");
      // Cloudinary creates a compact, cropped banner image instead of serving
      // the original full-size upload to every customer.
      image = image.replace("/image/upload/", "/image/upload/c_fill,w_960,h_320,g_auto,q_auto,f_auto/");
    }

    await addDoc(collection(db, "offers"), {
      name, type, value, scope, target, targetName, image,
      startAt: start ? new Date(start) : null,
      endAt: end ? new Date(end) : null,
      minimumOrderValue: minimumOrderValue || 0,
      active, createdAt: serverTimestamp()
    });

    [
      "offerName", "offerValue", "offerTarget",
      "offerStart", "offerEnd", "offerMinimumOrderValue"
    ].forEach((id) => {
      if ($(id)) $(id).value = "";
    });

    if ($("offerActive")) $("offerActive").checked = true;
    if ($("offerImageFile")) $("offerImageFile").value = "";
    if ($("offerImagePreview")) $("offerImagePreview").textContent = "Offer photo preview";
    message("offerMsg", "Offer Save ചെയ്തു.");
    await loadOffers();

  } catch (error) {
    message("offerMsg", error.message, true);
  }
}

async function toggleOffer(id) {
  try {
    requireOwner();
    const o = cachedOffers.find((item) => item.id === id);
    if (!o) return;
    await updateDoc(doc(db, "offers", id), {
      active: !o.active, updatedAt: serverTimestamp()
    });
    await loadOffers();
  } catch (error) {
    message("offerMsg", error.message, true);
  }
}

async function deleteOffer(id) {
  if (!confirm("ഈ Offer Delete ചെയ്യണോ?")) return;
  try {
    requireOwner();
    await deleteDoc(doc(db, "offers", id));
    await loadOffers();
    message("offerMsg", "Offer Delete ചെയ്തു.");
  } catch (error) {
    message("offerMsg", error.message, true);
  }
}

/* ORDER MANAGEMENT */

function timestampDate(value) {
  if (!value) return null;

  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000);
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

function formatOrderDate(value) {
  const date = timestampDate(value);
  return date ? date.toLocaleString("en-IN") : "Not recorded";
}

function orderCategory(status) {
  if(status==="delivered")return "completed";
  if(status==="cancelled")return "cancelled";
  if(status==="returned")return "returned";
  if(status==="preparing"||status==="out_for_delivery")return "live";
  return "pending";
}

function getOrderStatusDate(order) {
  if (order.status === "delivered") return formatOrderDate(order.completedAt);
  if (order.status === "cancelled") return formatOrderDate(order.cancelledAt);
  if (order.status === "returned") return formatOrderDate(order.returnedAt);

  if (order.status === "out_for_delivery") {
    return formatOrderDate(order.outForDeliveryAt || order.updatedAt);
  }
  if (order.status === "preparing") {
    return formatOrderDate(order.preparingAt || order.updatedAt);
  }
  if (order.status === "confirmed") {
    return formatOrderDate(order.confirmedAt || order.updatedAt);
  }

  return formatOrderDate(order.updatedAt || order.createdAt);
}

function ensureOrderTabs() {
 const container=$("allOrders");if(!container||$("adminOrderTabs"))return;
 const tabs=document.createElement("div");tabs.id="adminOrderTabs";tabs.className="admin-order-tabs";
 tabs.innerHTML='<button type="button" data-order-filter="live">Live Orders</button><button type="button" data-order-filter="pending">Pending Orders</button><button type="button" data-order-filter="completed">Completed Orders</button><button type="button" data-order-filter="cancelled">Cancelled Orders</button><button type="button" data-order-filter="returned">Returned Orders</button>';
 container.parentNode.insertBefore(tabs,container);
 tabs.addEventListener("click",e=>{const b=e.target.closest("[data-order-filter]");if(!b)return;activeOrderFilter=b.dataset.orderFilter;renderOrders();});
 const report=document.createElement("section");report.id="adminOrderReport";report.className="admin-order-report";
 report.innerHTML='<h3>Completed Delivery Report</h3><div class="admin-period-tabs"><button data-period="today">Today</button><button data-period="week">Weekly</button><button data-period="month">Monthly</button><button data-period="year">Yearly</button></div><div id="adminPeriodResult"></div>';
 tabs.parentNode.insertBefore(report,tabs);
 report.addEventListener("click",e=>{const b=e.target.closest("[data-period]");if(!b)return;renderOrderPeriod(b.dataset.period);});
}

function getAssignableStaff() {
  return cachedDeliveryStaff.filter((staff) =>
    staff.approved === true &&
    staff.disabled !== true &&
    typeof staff.uid === "string" &&
    staff.uid.length > 0
  );
}

function renderOrderPeriod(period="today") {
 const now=new Date();const start=new Date(now);
 if(period==="today")start.setHours(0,0,0,0);
 if(period==="week"){const day=(start.getDay()+6)%7;start.setDate(start.getDate()-day);start.setHours(0,0,0,0);}
 if(period==="month"){start.setDate(1);start.setHours(0,0,0,0);}
 if(period==="year"){start.setMonth(0,1);start.setHours(0,0,0,0);}
 const end=period==="today"?new Date(start.getTime()+86400000):period==="week"?new Date(start.getTime()+7*86400000):period==="month"?new Date(start.getFullYear(),start.getMonth()+1,1):new Date(start.getFullYear()+1,0,1);
 const rows=cachedOrders.filter(o=>o.status==="delivered").filter(o=>{const d=timestampDate(o.completedAt||o.updatedAt);return d&&d>=start&&d<end;});
 const total=rows.reduce((sum,o)=>sum+Number(o.total||0),0);
 const labels={today:"Today",week:"This Week",month:"This Month",year:"This Year"};
 const box=$("adminPeriodResult");if(box)box.innerHTML=`<div class="admin-period-total"><div><small>${labels[period]} Completed Orders</small><strong>${rows.length}</strong></div><div><small>Delivered Order Value</small><strong>${money(total)}</strong></div></div><p class="muted">Delivered സമയത്തെ രേഖപ്പെടുത്തിയ തീയതി അടിസ്ഥാനമാക്കിയുള്ള കണക്ക്.</p>`;
 document.querySelectorAll("[data-period]").forEach(b=>b.classList.toggle("active",b.dataset.period===period));
}
function renderOrders() {
  const container = $("allOrders");
  if (!container) return;

  ensureOrderTabs();

  const counts = {
    live: cachedOrders.filter(o => orderCategory(o.status) === "live").length,
    pending: cachedOrders.filter(o => orderCategory(o.status) === "pending").length,
    completed: cachedOrders.filter(o => orderCategory(o.status) === "completed").length,
    cancelled: cachedOrders.filter(o => orderCategory(o.status) === "cancelled").length,
    returned: cachedOrders.filter(o => orderCategory(o.status) === "returned").length
  };

  document.querySelectorAll("[data-order-filter]").forEach((button) => {
    const key = button.dataset.orderFilter;
    const labels = {
      pending: "Pending Delivery",
      completed: "Completed Delivery",
      cancelled: "Cancelled Delivery",
      returned: "Returned Delivery"
    };

    button.textContent = `${labels[key]} (${counts[key] || 0})`;
    button.style.fontWeight = activeOrderFilter === key ? "bold" : "normal";
    button.style.background = activeOrderFilter === key ? "#1769aa" : "";
    button.style.color = activeOrderFilter === key ? "#fff" : "";
  });

  const filteredOrders = cachedOrders.filter(
    order => orderCategory(order.status) === activeOrderFilter
  );

  if (!filteredOrders.length) {
    container.innerHTML = "<p>ഈ വിഭാഗത്തിൽ Orders ഒന്നും ലഭ്യമല്ല.</p>";
    return;
  }

  const statuses = ["placed", "confirmed", "preparing", "out_for_delivery"];
  const staffList = getAssignableStaff();

  container.innerHTML = filteredOrders.map((order) => {
    const items = Array.isArray(order.items) ? order.items : [];
    const assigned = staffList.find(s => s.uid === order.partnerUid);
    const status = order.status || "placed";
    const terminal = ["delivered", "cancelled", "returned"].includes(status);

    return `
      <div class="item-card">
        <h3>Order ${escapeHTML(order.orderCode || order.id)}</h3>
        <p><strong>Order ID:</strong> ${escapeHTML(order.id)}</p>
        <p><strong>Customer:</strong> ${escapeHTML(order.customerName || order.name || "-")}</p>
        <p><strong>Phone:</strong> ${escapeHTML(order.phone || order.customerPhone || "-")}</p>

        <p><strong>Booking Date & Time:</strong> ${escapeHTML(formatOrderDate(order.createdAt))}</p>
        <p><strong>Current Status:</strong> ${escapeHTML(status.replaceAll("_", " "))}</p>
        <p><strong>Status Date & Time:</strong> ${escapeHTML(getOrderStatusDate(order))}</p>

        ${order.completedAt ? `
          <p><strong>Completed:</strong> ${escapeHTML(formatOrderDate(order.completedAt))}</p>
        ` : ""}
        ${order.cancelledAt ? `
          <p><strong>Cancelled:</strong> ${escapeHTML(formatOrderDate(order.cancelledAt))}</p>
          <p><strong>Cancel Reason:</strong> ${escapeHTML(order.cancelledReason || "Not provided")}</p>
        ` : ""}
        ${order.returnedAt ? `
          <p><strong>Returned:</strong> ${escapeHTML(formatOrderDate(order.returnedAt))}</p>
          <p><strong>Return Reason:</strong> ${escapeHTML(order.returnReason || "Not provided")}</p>
        ` : ""}

        <p><strong>Address:</strong> ${escapeHTML(order.address || order.deliveryAddress || "-")}</p>
        ${orderCategory(status) === "pending" ? (() => {
          const lat = order.latitude ?? order.lat ?? order.location?.latitude ?? order.location?.lat ?? order.customerLocation?.latitude ?? order.customerLocation?.lat;
          const lng = order.longitude ?? order.lng ?? order.location?.longitude ?? order.location?.lng ?? order.customerLocation?.longitude ?? order.customerLocation?.lng;
          const target = lat != null && lng != null
            ? lat + "," + lng
            : (order.address || order.deliveryAddress || "") + " " + (order.pincode || order.pinCode || "");
          return target.trim()
            ? '<div class="admin-order-map"><strong>📍 Customer Location</strong><iframe title="Customer delivery location" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=' + encodeURIComponent(target) + '&output=embed"></iframe><a class="admin-map-link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(target) + '">Open in Google Maps ↗</a></div>'
            : '<p class="muted">📍 Customer location ലഭ്യമല്ല.</p>';
        })() : ""}
        <p><strong>PIN Code:</strong> ${escapeHTML(order.pincode || order.pinCode || "-")}</p>
        <p><strong>Payment:</strong> ${escapeHTML(order.paymentMethod || order.payment || "-")}</p>
        <p><strong>Total:</strong> ${money(order.total)}</p>

        <p><strong>Items:</strong></p>
        ${items.map(item => `
          <p class="muted">
            ${escapeHTML(item.name || item.productName || "Product")}
            × ${escapeHTML(item.quantity ?? item.qty ?? 1)}
            ${item.price != null ? " — " + money(item.price) : ""}
          </p>
        `).join("")}

        <hr>
        <h4>🚚 Delivery Partner Assignment</h4>
        <p><strong>Assigned:</strong>
          ${assigned ? escapeHTML(assigned.name || assigned.email) :
            order.partnerUid ? "Previously assigned partner (not in active staff list)" : "Not assigned"}
        </p>

        ${!terminal ? `
          <label for="assign-${escapeHTML(order.id)}">Select Delivery Partner</label>
          <select id="assign-${escapeHTML(order.id)}"
            data-assign-partner="${escapeHTML(order.id)}">
            <option value="">-- Select Approved Partner --</option>
            ${staffList.map(staff => `
              <option value="${escapeHTML(staff.uid)}"
                ${order.partnerUid === staff.uid ? "selected" : ""}>
                ${escapeHTML(staff.name || "Delivery Partner")} -
                ${escapeHTML(staff.phone || staff.email || "")}
              </option>
            `).join("")}
          </select>

          <button type="button" data-assign-order="${escapeHTML(order.id)}">
            Assign Delivery Partner
          </button>

          ${order.partnerUid ? `
            <button type="button" class="secondary"
              data-unassign-order="${escapeHTML(order.id)}">
              Remove Assignment
            </button>
          ` : ""}
        ` : ""}

        ${staffList.length === 0 && !terminal ? `
          <p class="muted">UID ബന്ധിപ്പിച്ച Approved Delivery Partner ഇപ്പോൾ ലഭ്യമല്ല.</p>
        ` : ""}

        <hr>
        ${!terminal ? `
          <label>Status</label>
          <select data-order-status="${escapeHTML(order.id)}">
            ${statuses.map(s => `
              <option value="${s}" ${status === s ? "selected" : ""}>
                ${s.replaceAll("_", " ")}
              </option>
            `).join("")}
            <option value="cancelled" ${status === "cancelled" ? "selected" : ""}>cancelled</option>
          </select>
          <button type="button" data-save-order="${escapeHTML(order.id)}">
            Update Order Status
          </button>
        ` : ""}

        ${status === "delivered" ? `
          <hr>
          <button type="button" class="danger"
            data-return-order="${escapeHTML(order.id)}">
            Mark as Returned Delivery
          </button>
        ` : ""}
      </div>
    `;
  }).join("");
}

function playOrderAlertTone() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!orderAlertAudio) orderAlertAudio = new AudioContextClass();
    if (orderAlertAudio.state === "suspended") orderAlertAudio.resume();
    const oscillator = orderAlertAudio.createOscillator();
    const gain = orderAlertAudio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, orderAlertAudio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, orderAlertAudio.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, orderAlertAudio.currentTime + 0.48);
    oscillator.connect(gain);
    gain.connect(orderAlertAudio.destination);
    oscillator.start();
    oscillator.stop(orderAlertAudio.currentTime + 0.5);
  } catch (error) {
    console.warn("Order alert sound unavailable:", error);
  }
}

function syncOrderAlertSound() {
  const hasPending = cachedOrders.some(order => (order.status || "placed") === "placed");
  if (orderAlertActive && hasPending && !orderAlertTimer) {
    playOrderAlertTone();
    orderAlertTimer = setInterval(playOrderAlertTone, 1800);
  } else if ((!hasPending || !orderAlertActive) && orderAlertTimer) {
    clearInterval(orderAlertTimer);
    orderAlertTimer = null;
    if (!hasPending) orderAlertActive = false;
  }
}

function startOrdersRealtimeListener() {
  requireOwner();
  if (stopOrdersListener) stopOrdersListener();
  stopOrdersListener = onSnapshot(collection(db, "orders"), snapshot => {
    const previousIds = knownOrderIds;
    cachedOrders = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    cachedOrders.sort((a, b) => {
      const dateA = timestampDate(a.createdAt)?.getTime() || 0;
      const dateB = timestampDate(b.createdAt)?.getTime() || 0;
      return dateB - dateA;
    });
    knownOrderIds = new Set(cachedOrders.map(order => order.id));
    const newPendingOrder = snapshot.docChanges().some(change =>
      change.type === "added" &&
      !previousIds.has(change.doc.id) &&
      (change.doc.data().status || "placed") === "placed"
    );
    if (newPendingOrder) {
      orderAlertActive = true;
      playOrderAlertTone();
      if (Notification.permission === "granted") {
        try {
          new Notification("ABI Express — പുതിയ ഓർഡർ", {
            body: "പുതിയ customer order ലഭിച്ചു. Admin തുറന്ന് പരിശോധിക്കുക.",
            tag: "abi-order-" + Date.now(),
            renotify: true
          });
        } catch (_) {}
      }
    }
    renderOrders();
    renderDeliveryStaff();
    syncOrderAlertSound();
  }, error => {
    console.error("Realtime order listener failed:", error);
    setLoginMessage("Live Order update ലഭ്യമല്ല: " + error.message, true);
  });
}

async function loadOrders() {
  requireOwner();
  if (stopOrdersListener) {
    renderOrders();
    renderDeliveryStaff();
    return;
  }
  const snapshot = await getDocs(collection(db, "orders"));
  cachedOrders = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
  cachedOrders.sort((a, b) => {
    const dateA = timestampDate(a.createdAt)?.getTime() || 0;
    const dateB = timestampDate(b.createdAt)?.getTime() || 0;
    return dateB - dateA;
  });
  knownOrderIds = new Set(cachedOrders.map(order => order.id));
  renderOrders();
  renderDeliveryStaff();
}

async function assignOrder(id) {
  try {
    requireOwner();
    const select = document.querySelector(`[data-assign-partner="${CSS.escape(id)}"]`);
    const uid = select?.value;
    if (!uid) throw new Error("ആദ്യം Delivery Partner തിരഞ്ഞെടുക്കുക.");

    const staff = getAssignableStaff().find(item => item.uid === uid);
    if (!staff) throw new Error("ഈ Delivery Partner ഇപ്പോൾ Assign ചെയ്യാൻ യോഗ്യനല്ല.");

    const order = cachedOrders.find(item => item.id === id);
    if (!order) throw new Error("Order കണ്ടെത്താനായില്ല.");

    if (["delivered", "cancelled", "returned"].includes(order.status)) {
      throw new Error("Completed, Cancelled, Returned Order Assign ചെയ്യാനാവില്ല.");
    }

    await updateDoc(doc(db, "orders", id), {
      partnerUid: staff.uid,
      partnerEmail: staff.email || staff.id,
      partnerName: staff.name || "",
      assignedAt: serverTimestamp(),
      assignedBy: currentUser.uid,
      updatedAt: serverTimestamp()
    });

    message("authMsg", "Delivery Partner Order-ലേക്ക് Assign ചെയ്തു.");
    await loadOrders();

  } catch (error) {
    setLoginMessage(error.message || "Order Assign ചെയ്യാനായില്ല.", true);
  }
}

async function unassignOrder(id) {
  try {
    requireOwner();
    if (!confirm("ഈ Order-ൽ നിന്ന് Delivery Partner-നെ മാറ്റണോ?")) return;

    const order = cachedOrders.find(item => item.id === id);
    if (!order || ["delivered", "cancelled", "returned"].includes(order.status)) {
      throw new Error("ഈ Order-ൽ നിന്ന് Assignment മാറ്റാനാവില്ല.");
    }

    await updateDoc(doc(db, "orders", id), {
      partnerUid: null,
      partnerEmail: null,
      partnerName: null,
      assignedAt: null,
      assignedBy: null,
      updatedAt: serverTimestamp()
    });

    message("authMsg", "Delivery Partner Assignment നീക്കി.");
    await loadOrders();

  } catch (error) {
    setLoginMessage(error.message || "Assignment നീക്കാനായില്ല.", true);
  }
}

async function updateOrderStatus(id) {
  try {
    requireOwner();

    const select = document.querySelector(`[data-order-status="${CSS.escape(id)}"]`);
    if (!select) return;

    const newStatus = select.value;
    const order = cachedOrders.find(item => item.id === id);
    if (!order) return;

    if (newStatus === "delivered") {
      alert("Delivery OTP verification ഇല്ലാതെ Admin-ന് Delivered ആക്കാൻ കഴിയില്ല.");
      select.value = order.status || "placed";
      return;
    }

    if (newStatus === "returned") {
      alert("Returned Status മാറ്റാൻ Return നിയന്ത്രണം ഉപയോഗിക്കുക.");
      select.value = order.status || "placed";
      return;
    }

    if (["delivered", "cancelled", "returned"].includes(order.status)) {
      alert("Completed / Cancelled / Returned Order Status മാറ്റാൻ കഴിയില്ല.");
      select.value = order.status || "placed";
      return;
    }

    const updateData = {
      status: newStatus,
      updatedAt: serverTimestamp()
    };

    if (newStatus === "confirmed") {
      updateData.confirmedAt = serverTimestamp();
    } else if (newStatus === "preparing") {
      updateData.preparingAt = serverTimestamp();
    } else if (newStatus === "out_for_delivery") {
      updateData.outForDeliveryAt = serverTimestamp();
    }

    if (newStatus === "cancelled") {
      if (!confirm("ഈ Order Cancel ചെയ്യണോ?")) {
        select.value = order.status || "placed";
        return;
      }

      const reason = prompt("Cancel ചെയ്യാനുള്ള കാരണം നൽകുക:");
      if (reason === null) {
        select.value = order.status || "placed";
        return;
      }

      updateData.cancelledAt = serverTimestamp();
      updateData.cancelledReason = reason.trim();
    }

    await updateDoc(doc(db, "orders", id), updateData);
    await loadOrders();
    message("authMsg", "Order Status Update ചെയ്തു.");

  } catch (error) {
    setLoginMessage(error.message, true);
  }
}

async function markOrderReturned(id) {
  try {
    requireOwner();

    const order = cachedOrders.find(item => item.id === id);
    if (!order || order.status !== "delivered") {
      throw new Error("Delivered Order മാത്രമേ Returned ആക്കാനാകൂ.");
    }

    if (!confirm("ഈ Completed Order Returned Delivery ആക്കണോ?")) return;

    const reason = prompt("Return ചെയ്യാനുള്ള കാരണം നൽകുക:");
    if (reason === null) return;

    if (!reason.trim()) {
      throw new Error("Return കാരണം നൽകണം.");
    }

    await updateDoc(doc(db, "orders", id), {
      status: "returned",
      returnedAt: serverTimestamp(),
      returnReason: reason.trim(),
      returnedBy: currentUser.uid,
      updatedAt: serverTimestamp()
    });

    activeOrderFilter = "returned";
    await loadOrders();
    message("authMsg", "Order Returned Delivery ആയി രേഖപ്പെടുത്തി.");

  } catch (error) {
    setLoginMessage(error.message, true);
  }
}

/* DELIVERY PARTNER APPROVAL */

async function approvePartner() {
  try {
    requireOwner();
    const name = $("partnerName")?.value.trim();
    const email = $("partnerEmail")?.value.trim().toLowerCase();

    if (!name || !email || !email.includes("@")) {
      throw new Error("Partner Name, Registered Email ശരിയായി നൽകുക.");
    }

    await setDoc(doc(db, "partners", email), {
      name, email, approved: true, disabled: false,
      updatedAt: serverTimestamp(), approvedAt: serverTimestamp()
    }, { merge: true });

    $("partnerName").value = "";
    $("partnerEmail").value = "";
    message("partnerMsg", "Delivery Partner Approved.");
    await loadDeliveryStaff();

  } catch (error) {
    message("partnerMsg", error.message, true);
  }
}

/* DELIVERY STAFF MANAGEMENT */

function staffStatus(staff) {
  if (staff.disabled === true) return "Disabled";
  if (staff.approved === true) return "Approved";
  return "Waiting for approval";
}

async function loadDeliveryStaff() {
  requireOwner();
  const snapshot = await getDocs(collection(db, "partners"));
  cachedDeliveryStaff = snapshot.docs.map((item) => ({
    id: item.id, ...item.data()
  }));
  renderDeliveryStaff();
}

function renderDeliveryStaff() {
  const container = $("deliveryStaffList");
  if (!container) return;

  if (!cachedDeliveryStaff.length) {
    container.innerHTML = "<p>Delivery Staff ആരെയും ചേർത്തിട്ടില്ല.</p>";
    return;
  }

  container.innerHTML = cachedDeliveryStaff.map((staff) => `
    <div class="item-card">
      <h3>🚚 ${escapeHTML(staff.name || "Name not provided")}</h3>
      <p><strong>Phone:</strong> ${escapeHTML(staff.phone || "-")}</p>
      <p><strong>Email:</strong> ${escapeHTML(staff.email || staff.id)}</p>
      <p><strong>Vehicle:</strong> ${escapeHTML(staff.vehicle || "-")}</p>
      <p><strong>Licence:</strong> ${escapeHTML(staff.licence || "-")}</p>
      <p><strong>Completed Deliveries:</strong> ${cachedOrders.filter(order => order.status === "delivered" && (order.partnerUid === staff.uid || order.partnerUid === staff.id)).length}</p>
      <p><strong>Status:</strong> ${escapeHTML(staffStatus(staff))}</p>
      <p><strong>Login UID:</strong> ${staff.uid ? "Linked" : "Not linked yet"}</p>
      ${staff.approved !== true ? `
        <button data-staff-action="approve" data-staff-id="${escapeHTML(staff.id)}">Approve Staff</button>
      ` : ""}
      ${staff.disabled === true ? `
        <button data-staff-action="enable" data-staff-id="${escapeHTML(staff.id)}">Enable Staff</button>
      ` : `
        <button class="secondary" data-staff-action="disable"
          data-staff-id="${escapeHTML(staff.id)}">Disable Staff</button>
      `}
    </div>
  `).join("");
}

async function saveDeliveryStaff() {
  try {
    requireOwner();
    const name = $("staffName")?.value.trim();
    const phone = $("staffPhone")?.value.trim();
    const email = $("staffEmail")?.value.trim().toLowerCase();
    const vehicle = $("staffVehicle")?.value.trim();
    const licence = $("staffLicence")?.value.trim();

    if (!name || !phone || !email) {
      throw new Error("Staff Name, Phone, Email എന്നിവ നിർബന്ധമാണ്.");
    }
    if (!email.includes("@")) throw new Error("ശരിയായ Email നൽകുക.");

    const existing = cachedDeliveryStaff.find((item) => item.id === email);

    await setDoc(doc(db, "partners", email), {
      name, phone, email, vehicle, licence,
      approved: existing?.approved === true,
      disabled: existing?.disabled === true,
      uid: existing?.uid || null,
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp()
    }, { merge: true });

    ["staffName", "staffPhone", "staffEmail", "staffVehicle", "staffLicence"]
      .forEach((id) => { if ($(id)) $(id).value = ""; });

    message("staffMessage", "Delivery Staff വിവരങ്ങൾ ചേർത്തു. ഇനി Approve ചെയ്യാം.");
    await loadDeliveryStaff();

  } catch (error) {
    message("staffMessage", error.message, true);
  }
}

async function changeDeliveryStaffStatus(email, action) {
  try {
    requireOwner();
    const staff = cachedDeliveryStaff.find((item) => item.id === email);
    if (!staff) throw new Error("Delivery Staff വിവരങ്ങൾ കണ്ടെത്താനായില്ല.");

    const staffRef = doc(db, "partners", email);

    if (action === "approve") {
      await updateDoc(staffRef, {
        approved: true, disabled: false,
        approvedAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
    } else if (action === "disable") {
      if (!confirm("ഈ Delivery Staff അക്കൗണ്ട് Disable ചെയ്യണോ?")) return;
      await updateDoc(staffRef, {
        disabled: true, updatedAt: serverTimestamp()
      });
    } else if (action === "enable") {
      await updateDoc(staffRef, {
        disabled: false, updatedAt: serverTimestamp()
      });
    }

    message("staffMessage", "Delivery Staff Status Update ചെയ്തു.");
    await loadDeliveryStaff();
    await loadOrders();

  } catch (error) {
    message("staffMessage", error.message, true);
  }
}

/* DASHBOARD */

async function loadDashboard() {
  await Promise.all([
    loadProducts(),
    loadCategories(),
    loadOffers(),
    loadDeliveryStaff()
  ]);

  await loadOrders();
}

/* EVENT HANDLERS */


/* ADMIN MULTI-PAGE NAVIGATION */
async function loadStoreStatus() {
  try {
    const snapshot = await getDoc(doc(db, "appSettings", "storeStatus"));
    updateStoreStatusUI(snapshot.exists() && snapshot.data().online === true);
  } catch (error) {
    console.error("Store status load failed:", error);
    updateStoreStatusUI(false);
  }
}

function updateStoreStatusUI(online) {
  const button = $("storeStatusToggle");
  const label = $("storeStatusLabel");
  const badge = $("storeStatusBadge");
  if (button) {
    button.textContent = online ? "Go Offline" : "Go Online";
    button.classList.toggle("is-online", online);
  }
  if (label) {
    label.textContent = online ? "നിങ്ങളുടെ സ്റ്റോർ ഇപ്പോൾ ഓൺലൈനിലാണ്" : "നിങ്ങളുടെ സ്റ്റോർ ഇപ്പോൾ ഓഫ്‌ലൈനിലാണ്";
    label.className = online ? "online" : "offline";
  }
  if (badge) {
    badge.textContent = online ? "ONLINE" : "OFFLINE";
    badge.className = online ? "online" : "offline";
  }
}

async function toggleStoreStatus() {
  try {
    requireOwner();
    const snapshot = await getDoc(doc(db, "appSettings", "storeStatus"));
    const next = !(snapshot.exists() && snapshot.data().online === true);
    await setDoc(doc(db, "appSettings", "storeStatus"), {
      online: next, updatedAt: serverTimestamp(), updatedBy: currentUser.uid
    }, { merge: true });
    updateStoreStatusUI(next);
  } catch (error) {
    alert("സ്റ്റോർ സ്റ്റാറ്റസ് മാറ്റാനായില്ല: " + error.message);
  }
}

/* ADMIN MOBILE APP NAVIGATION */
function setupAdminPages() {
  const area = $("adminArea");
  if (!area || $("adminPagesShell")) return;
  const cards = [...area.querySelectorAll(":scope > .section-card")];
  const dashboard = cards[0];
  const product = $("adminProductsSection");
  const category = cards.find(x => x.querySelector("#addCategory"));
  const offers = cards.find(x => x.querySelector("#saveOffer"));
  const orders = cards.find(x => x.querySelector("#allOrders"));
  const approval = cards.find(x => x.querySelector("#approvePartner"));
  const staff = $("deliveryStaffManagement");
  const footer = area.querySelector(".admin-footer");

  const shell = document.createElement("div");
  shell.id = "adminPagesShell";
  const pages = document.createElement("div");
  pages.id = "adminPageViews";
  const definitions = [
    ["home","Home"],["orders","Orders"],["addproduct","Add Product"],["menu","Menu"],
    ["myproducts","My Products"],["categories","Categories"],["offers","Offers & Promotions"],
    ["staff","Delivery Staff"],["profile","My Profile"],["earnings","Reports & Earnings"],
    ["privacy","Privacy Policy"],["account","Account & Settings"]
  ];
  definitions.forEach(([id,title]) => {
    const page = document.createElement("section");
    page.className = "admin-page" + (id === "home" ? " active" : "");
    page.id = "adminPage-" + id;
    const heading = document.createElement("div");
    heading.className = "admin-subpage-heading";
    heading.innerHTML = '<button type="button" class="admin-back" data-go="menu">‹</button><h2>' + title + '</h2>';
    page.append(heading);
    pages.append(page);
  });
  shell.append(pages);
  area.insertBefore(shell, dashboard);
  const move = (node,id) => { if (node) $("adminPage-" + id).append(node); };
  move(dashboard,"home");
  $("signout")?.remove();
  move(orders,"orders");
  move(product,"addproduct");
  move(category,"categories");
  move(offers,"offers");
  move(approval,"account");
  move(staff,"staff");


  if (product) {
    const listTitle = product.querySelector("#adminProducts")?.previousElementSibling;
    if (listTitle && listTitle.tagName === "H3") {
      const listCard = document.createElement("section");
      listCard.className = "section-card admin-myproducts-list";
      listCard.append(listTitle,$("adminProducts"));
      $("adminPage-myproducts").append(listCard);
    }
    const title = product.querySelector("h2");
    if (title) title.textContent = "➕ Add Product";
  }

  const home = $("adminPage-home");
  const welcome = document.createElement("section");
  welcome.className = "admin-welcome";
  welcome.innerHTML = '<small>ABI EXPRESS • OWNER DASHBOARD</small><h2>Welcome to ABI Express</h2><p>നിങ്ങളുടെ ഓർഡറുകളും ഉൽപ്പന്നങ്ങളും ഇവിടെ നിയന്ത്രിക്കാം.</p><div class="admin-store-state"><span id="storeStatusBadge">OFFLINE</span><p id="storeStatusLabel" class="offline">നിങ്ങളുടെ സ്റ്റോർ ഇപ്പോൾ ഓഫ്‌ലൈനിലാണ്</p><button type="button" id="storeStatusToggle">Go Online</button></div>';
  home.prepend(welcome);
  const stats = document.createElement("div");
  stats.id = "adminStats";
  stats.className = "admin-stats";
  home.append(stats);
  const shortcuts = document.createElement("div");
  shortcuts.className = "admin-shortcuts";
  shortcuts.innerHTML = '<button data-go="orders"><b>📦 Orders</b><span>ഓർഡറുകളും കസ്റ്റമർ ലൊക്കേഷനും</span></button><button data-go="addproduct"><b>➕ Add Product</b><span>പുതിയ ഉൽപ്പന്നം ചേർക്കുക</span></button><button data-go="myproducts"><b>🛍️ My Products</b><span>കാറ്റഗറി തിരിച്ച് കാണുക</span></button><button data-go="categories"><b>🗂️ Categories</b><span>കാറ്റഗറികൾ നിയന്ത്രിക്കുക</span></button>';
  home.append(shortcuts);

  const menu = $("adminPage-menu");
  const profile = document.createElement("section");
  profile.className = "admin-profile-card";
  const ownerName = currentUser?.displayName || "ABI Express Owner";
  profile.innerHTML = '<div class="admin-avatar">A</div><div><strong>' + escapeHTML(ownerName) + '</strong><p>Owner • ABI Express Fresh Delivery</p></div>';
  menu.append(profile);
  const menuItems = [
    ["myproducts","🛍️","My Products","കാറ്റഗറി തിരിച്ച് ഉൽപ്പന്നങ്ങൾ"],
    ["categories","🗂️","Categories","കാറ്റഗറികൾ നിയന്ത്രിക്കുക"],
    ["offers","🎁","Offers & Promotions","ഓഫറുകൾ നിയന്ത്രിക്കുക"],
    ["staff","🚚","Delivery Staff","സ്റ്റാഫും ഡെലിവറി കണക്കും"],
    ["earnings","📊","Reports & Earnings","ദിവസം, ആഴ്ച, മാസം, വർഷം"],
    ["profile","👤","My Profile","ഉടമയുടെ പ്രൊഫൈൽ"],
    ["account","⚙️","Account & Settings","അക്കൗണ്ട് ക്രമീകരണങ്ങൾ"],
    ["privacy","🔒","Privacy Policy","സ്വകാര്യതാ നയം"]
  ];
  const menuList = document.createElement("div");
  menuList.className = "admin-menu-list";
  menuItems.forEach(([id,icon,title,desc]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.go = id;
    button.innerHTML = '<span class="admin-menu-icon">' + icon + '</span><span class="admin-menu-copy"><strong>' + title + '</strong><small>' + desc + '</small></span><span class="admin-menu-arrow">›</span>';
    menuList.append(button);
  });
  menu.append(menuList);

  const staffCard = staff?.querySelector(".section-card") || staff;
  if (staffCard) {
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "admin-add-staff";
    addButton.textContent = "+ Add Delivery Boys";
    const formWrap = document.createElement("div");
    formWrap.id = "adminStaffAddForm";
    formWrap.className = "admin-staff-form";
    formWrap.hidden = true;
    ["staffName","staffPhone","staffEmail","staffVehicle","staffLicence","saveDeliveryStaff","staffMessage"].forEach(id => {
      const el = $(id);
      const label = staffCard.querySelector('label[for="' + id + '"]');
      if (label) { label.hidden = false; formWrap.append(label); }
      if (el) { el.hidden = false; formWrap.append(el); }
    });
    const formHeading = [...staffCard.querySelectorAll("h3")].find(h => /Add New Delivery Partner/i.test(h.textContent));
    if (formHeading) formHeading.remove();
    staffCard.append(addButton,formWrap);
    addButton.addEventListener("click", () => {
      formWrap.hidden = !formWrap.hidden;
      addButton.textContent = formWrap.hidden ? "+ Add Delivery Boys" : "− Close Add Staff";
    });
    const headings = staffCard.querySelectorAll("h3");
    if (headings.length) headings[headings.length-1].textContent = "Current Delivery Staff";
  }

  const earnings = $("adminPage-earnings");
  const report = document.createElement("section");
  report.className = "section-card";
  report.innerHTML = '<h3>Completed Delivery Report</h3><div class="admin-period-tabs"><button data-period="today" class="active">Today</button><button data-period="week">Weekly</button><button data-period="month">Monthly</button><button data-period="year">Yearly</button></div><div id="adminPeriodResult"></div>';
  earnings.append(report);
  earnings.addEventListener("click", event => {
    const button = event.target.closest("[data-period]");
    if (button) renderOrderPeriod(button.dataset.period);
  });

  $("adminPage-profile").innerHTML += '<section class="section-card"><h3>Owner Profile</h3><p><strong>Name:</strong> ' + escapeHTML(ownerName) + '</p><p><strong>Email:</strong> ' + escapeHTML(currentUser?.email || "-") + '</p></section>';
  $("adminPage-privacy").innerHTML += '<section class="section-card"><h3>Privacy Policy</h3><p>ABI Express ഉപഭോക്താക്കളുടെയും സ്റ്റാഫിന്റെയും വിവരങ്ങൾ ഓർഡർ കൈകാര്യം ചെയ്യുന്നതിനും ഡെലിവറി പൂർത്തിയാക്കുന്നതിനും മാത്രം ഉപയോഗിക്കുന്നു.</p><p>അനുമതിയില്ലാതെ വ്യക്തിഗത വിവരങ്ങൾ പങ്കിടില്ല.</p></section>';
  const accountCard = document.createElement("section");
  accountCard.className = "section-card";
  accountCard.innerHTML = '<h3>Account & Settings</h3><p>Owner account controls</p>';
  $("adminPage-account").append(accountCard);
  if (footer) {
    const logout = footer.querySelector("#signoutBottom");
    if (logout) logout.textContent = "Logout";
    $("adminPage-account").append(footer);
  }

  const nav = document.createElement("nav");
  nav.className = "admin-bottom";
  nav.innerHTML = '<button data-page="home" class="active"><span>🏠</span><small>Home</small></button><button data-page="orders"><span>📦</span><small>Orders</small></button><button data-page="addproduct"><span>➕</span><small>Add Product</small></button><button data-page="menu"><span>☰</span><small>Menu</small></button>';
  area.append(nav);
  const show = id => {
    pages.querySelectorAll(".admin-page").forEach(page => page.classList.toggle("active",page.id === "adminPage-" + id));
    nav.querySelectorAll("[data-page]").forEach(button => button.classList.toggle("active",button.dataset.page === id));
    window.scrollTo({top:0,behavior:"instant"});
    if (id === "earnings") renderOrderPeriod("today");
  };
  area.addEventListener("click",event => {
    const target = event.target.closest("[data-page],[data-go]");
    if (target) show(target.dataset.page || target.dataset.go);
    const categoryToggle = event.target.closest("[data-cat-toggle]");
    if (categoryToggle) {
      const panel = [...area.querySelectorAll("[data-cat-panel]")].find(item => item.dataset.catPanel === categoryToggle.dataset.catToggle);
      if (panel) panel.hidden = !panel.hidden;
    }
  });
  $("storeStatusToggle")?.addEventListener("click",toggleStoreStatus);
  loadStoreStatus();
}

function bindEvents() {
  $("signin")?.addEventListener("click", async () => {
    try {
      const email = $("email")?.value.trim();
      const password = $("password")?.value;
      if (!email || !password) {
        throw new Error("Admin Email, Password നൽകുക.");
      }

      setLoginMessage("Login പരിശോധിക്കുന്നു...");
      const result = await signInWithEmailAndPassword(auth, email, password);

      if (result.user.uid !== OWNER_UID) {
        await signOut(auth);
        throw new Error("ഈ അക്കൗണ്ടിന് Owner Admin പ്രവേശനം ഇല്ല.");
      }

      setLoginMessage("Owner Login വിജയിച്ചു.");

    } catch (error) {
      setLoginMessage(error.message, true);
    }
  });

  $("signout")?.addEventListener("click", async () => {
    try {
      await signOut(auth);
      setLoginMessage("Signed out.");
    } catch (error) {
      setLoginMessage(error.message, true);
    }
  });

  $("saveProduct")?.addEventListener("click", saveProduct);
  $("addCategory")?.addEventListener("click", addCategory);
  $("saveOffer")?.addEventListener("click", saveOffer);
  $("offerType")?.addEventListener("change", updateOfferValueUI);
  $("offerScope")?.addEventListener("change", updateOfferTargetOptions);
  updateOfferValueUI();
  updateOfferTargetOptions();
  $("approvePartner")?.addEventListener("click", approvePartner);
  $("saveDeliveryStaff")?.addEventListener("click", saveDeliveryStaff);

  $("deliveryStaffList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-staff-action]");
    if (button) {
      changeDeliveryStaffStatus(
        button.dataset.staffId,
        button.dataset.staffAction
      );
    }
  });

  $("adminProducts")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-product]");
    const toggle = event.target.closest("[data-toggle-product]");
    const remove = event.target.closest("[data-delete-product]");

    if (edit) {
      document.querySelectorAll(".admin-page").forEach(page => page.classList.toggle("active", page.id === "adminPage-addproduct"));
      document.querySelectorAll(".admin-bottom [data-page]").forEach(button => button.classList.toggle("active", button.dataset.page === "addproduct"));
      editProduct(edit.dataset.editProduct);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    if (toggle) toggleProduct(toggle.dataset.toggleProduct);
    if (remove) deleteProduct(remove.dataset.deleteProduct);
  });

  $("adminCategories")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-category]");
    const toggle = event.target.closest("[data-toggle-category]");
    const remove = event.target.closest("[data-delete-category]");

    if (edit) editCategory(edit.dataset.editCategory);
    if (toggle) toggleCategory(toggle.dataset.toggleCategory);
    if (remove) deleteCategory(remove.dataset.deleteCategory);
  });

  $("adminOffers")?.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-toggle-offer]");
    const remove = event.target.closest("[data-delete-offer]");

    if (toggle) toggleOffer(toggle.dataset.toggleOffer);
    if (remove) deleteOffer(remove.dataset.deleteOffer);
  });

  $("allOrders")?.addEventListener("click", (event) => {
    const assign = event.target.closest("[data-assign-order]");
    const unassign = event.target.closest("[data-unassign-order]");
    const update = event.target.closest("[data-save-order]");
    const returnButton = event.target.closest("[data-return-order]");

    if (assign) assignOrder(assign.dataset.assignOrder);
    if (unassign) unassignOrder(unassign.dataset.unassignOrder);
    if (update) updateOrderStatus(update.dataset.saveOrder);
    if (returnButton) markOrderReturned(returnButton.dataset.returnOrder);
  });

  $("signoutBottom")?.addEventListener("click", () => signOut(auth));
  $("enableAdminNotifications")?.addEventListener("click", enableAdminPushNotifications);

  setupImagePreview();
}

/* AUTH STATE */

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  const login = $("adminLogin");
  const area = $("adminArea");

  if (!user) {
    if (stopOrdersListener) { stopOrdersListener(); stopOrdersListener = null; }
    if (orderAlertTimer) { clearInterval(orderAlertTimer); orderAlertTimer = null; }
    if (login) login.hidden = false;
    if (area) area.hidden = true;
    setLoginMessage("Please sign in.");
    return;
  }

  if (user.uid !== OWNER_UID) {
    if (stopOrdersListener) { stopOrdersListener(); stopOrdersListener = null; }
    if (orderAlertTimer) { clearInterval(orderAlertTimer); orderAlertTimer = null; }
    await signOut(auth);
    if (login) login.hidden = false;
    if (area) area.hidden = true;
    setLoginMessage("Unauthorized account. Owner access only.", true);
    return;
  }

  if (login) login.hidden = true;
  if (area) area.hidden = false;

  try {
    setupAdminPages();
    await loadDashboard();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./firebase-messaging-sw.js", { scope: "./" })
        .catch(error => console.warn("Admin service worker registration failed:", error));
    }
    startOrdersRealtimeListener();
    setLoginMessage("Welcome, ABI Express Owner.");
  } catch (error) {
    setLoginMessage(
      "Admin data load ചെയ്യാനായില്ല: " + error.message,
      true
    );
  }
});

ensurePhoneLoginUI();
bindEvents();
