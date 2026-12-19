
import {
  auth,
  db,
  storage,
  OWNER_UID,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  linkWithPhoneNumber,
  signOut,
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  setDoc,
  serverTimestamp,
  ref,
  uploadBytes,
  getDownloadURL
} from "./common.js";

const CLOUDINARY_CLOUD = "fpceyhyj";
const CLOUDINARY_PRESET = "abi_express_products";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let editingProductId = null;
let recaptchaVerifier = null;
let otpConfirmation = null;
let cachedProducts = [];
let cachedCategories = [];
let cachedOffers = [];
let cachedOrders = [];
let cachedDeliveryStaff = [];

const escapeHTML = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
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

/* =====================================
   OWNER PHONE OTP LOGIN
===================================== */

function ensurePhoneLoginUI() {
  const login = $("adminLogin");
  if (!login || $("adminPhoneLogin")) return;

  const box = document.createElement("div");
  box.id = "adminPhoneLogin";

  box.innerHTML = `
    <hr>
    <h3>📱 Owner Phone OTP Login</h3>
    <p class="muted">
      ആദ്യം നിലവിലുള്ള Owner Email Login ഉപയോഗിച്ച് ഫോൺ നമ്പർ Link ചെയ്യുക.
      അതിനുശേഷം Phone OTP Login ഉപയോഗിക്കാം.
    </p>

    <label for="ownerPhone">Owner Mobile Number (+91 ഉൾപ്പെടെ)</label>
    <input id="ownerPhone" type="tel" placeholder="+919876543210"
      autocomplete="tel">

    <button id="linkOwnerPhone" type="button">
      Link Phone to Owner Account
    </button>

    <hr>

    <label for="adminOtpPhone">Linked Owner Phone Number</label>
    <input id="adminOtpPhone" type="tel" placeholder="+919876543210"
      autocomplete="tel">

    <button id="sendAdminOtp" type="button">Send Login OTP</button>

    <div id="adminOtpArea" hidden>
      <label for="adminOtpCode">6 Digit OTP</label>
      <input id="adminOtpCode" type="text" inputmode="numeric"
        maxlength="6" placeholder="Enter OTP">
      <button id="verifyAdminOtp" type="button">
        Verify OTP & Login
      </button>
    </div>

    <div id="adminRecaptcha"></div>
    <p id="phoneAuthMsg" class="muted" aria-live="polite"></p>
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

  if (/^[6-9]\d{9}$/.test(phone)) {
    phone = "+91" + phone;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error("ശരിയായ country code ഉൾപ്പെട്ട മൊബൈൽ നമ്പർ നൽകുക.");
  }

  return phone;
}

async function createRecaptcha() {
  if (recaptchaVerifier) {
    try {
      await recaptchaVerifier.clear();
    } catch (_) {}
    recaptchaVerifier = null;
  }

  const container = $("adminRecaptcha");
  if (container) container.innerHTML = "";

  const { RecaptchaVerifier } = await import(
    "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js"
  );

  recaptchaVerifier = new RecaptchaVerifier(auth, "adminRecaptcha", {
    size: "normal",
    callback: () => phoneMessage("Verification complete."),
    "expired-callback": () =>
      phoneMessage("reCAPTCHA കാലഹരണപ്പെട്ടു. വീണ്ടും ശ്രമിക്കുക.", true)
  });

  await recaptchaVerifier.render();
  return recaptchaVerifier;
}

async function linkOwnerPhone() {
  try {
    const email = $("email")?.value.trim();
    const password = $("password")?.value;

    if (!email || !password) {
      throw new Error("ആദ്യം Owner Email, Password നൽകുക.");
    }

    const phone = normalizePhone($("ownerPhone")?.value);
    phoneMessage("Owner അക്കൗണ്ട് പരിശോധിക്കുന്നു...");

    let user = auth.currentUser;

    if (!user || user.uid !== OWNER_UID) {
      const result = await signInWithEmailAndPassword(auth, email, password);
      user = result.user;
    }

    if (user.uid !== OWNER_UID) {
      await signOut(auth);
      throw new Error("ഇത് അംഗീകൃത Owner അക്കൗണ്ട് അല്ല.");
    }

    if (user.phoneNumber === phone) {
      phoneMessage("ഈ ഫോൺ നമ്പർ ഇതിനകം Owner അക്കൗണ്ടിൽ Link ചെയ്തിട്ടുണ്ട്.");
      return;
    }

    if (user.phoneNumber) {
      throw new Error(
        "ഈ Owner അക്കൗണ്ടിൽ മറ്റൊരു ഫോൺ നമ്പർ ഇതിനകം Link ചെയ്തിട്ടുണ്ട്."
      );
    }

    const verifier = await createRecaptcha();
    otpConfirmation = await linkWithPhoneNumber(user, phone, verifier);

    $("adminOtpArea").hidden = false;
    phoneMessage("OTP അയച്ചു. താഴെ ലഭിച്ച 6 അക്ക OTP നൽകുക.");

  } catch (error) {
    phoneMessage(error.message || "Phone linking പരാജയപ്പെട്ടു.", true);
  }
}

async function sendOwnerOtp() {
  try {
    const phone = normalizePhone($("adminOtpPhone")?.value);
    phoneMessage("OTP അയക്കുന്നു...");

    const verifier = await createRecaptcha();
    otpConfirmation = await signInWithPhoneNumber(auth, phone, verifier);

    $("adminOtpArea").hidden = false;
    phoneMessage("OTP അയച്ചു. 6 അക്ക OTP നൽകുക.");

  } catch (error) {
    phoneMessage(error.message || "OTP അയക്കാൻ കഴിഞ്ഞില്ല.", true);
  }
}

async function verifyOwnerOtp() {
  try {
    const code = $("adminOtpCode")?.value.trim();

    if (!otpConfirmation || !/^\d{6}$/.test(code || "")) {
      throw new Error("ശരിയായ 6 അക്ക OTP നൽകുക.");
    }

    phoneMessage("OTP പരിശോധിക്കുന്നു...");

    const result = await otpConfirmation.confirm(code);

    if (result.user.uid !== OWNER_UID) {
      await signOut(auth);
      throw new Error("ഈ ഫോൺ നമ്പർ Owner അക്കൗണ്ടുമായി ബന്ധിപ്പിച്ചിട്ടില്ല.");
    }

    phoneMessage("Owner Phone Login വിജയിച്ചു.");

  } catch (error) {
    phoneMessage(error.message || "OTP Verification പരാജയപ്പെട്ടു.", true);
  }
}

/* =====================================
   PRODUCT IMAGE UPLOAD
===================================== */

async function uploadProductPhoto(file) {
  if (!file) return "";

  if (!file.type.startsWith("image/")) {
    throw new Error("Image file മാത്രം തിരഞ്ഞെടുക്കുക.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Photo 5 MB-ൽ താഴെയായിരിക്കണം.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_PRESET);
  formData.append("folder", "abi-express/products");

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`,
    {
      method: "POST",
      body: formData
    }
  );

  const data = await response.json();

  if (!response.ok || !data.secure_url) {
    throw new Error(data.error?.message || "Photo Upload പരാജയപ്പെട്ടു.");
  }

  return data.secure_url;
}

function setupImagePreview() {
  $("pImageFile")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    const preview = $("imagePreview");

    if (!file || !preview) return;

    if (!file.type.startsWith("image/")) {
      message("productMsg", "Image file മാത്രം തിരഞ്ഞെടുക്കുക.", true);
      return;
    }

    const url = URL.createObjectURL(file);

    preview.innerHTML = `
      <img src="${url}" alt="Product preview"
        style="width:100%;max-height:190px;object-fit:contain">
    `;
  });
}

/* =====================================
   PRODUCT MANAGEMENT
===================================== */

async function loadProducts() {
  requireOwner();

  const snapshot = await getDocs(collection(db, "products"));

  cachedProducts = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  renderProducts();
  updateCategoryOptions();
}

function renderProducts() {
  const container = $("adminProducts");
  if (!container) return;

  if (!cachedProducts.length) {
    container.innerHTML = "<p class='muted'>Products ഒന്നും ചേർത്തിട്ടില്ല.</p>";
    return;
  }

  container.innerHTML = cachedProducts.map((p) => `
    <div class="item-card">
      ${p.image ? `
        <img src="${escapeHTML(p.image)}" alt="${escapeHTML(p.name)}"
          style="width:90px;height:75px;object-fit:contain">
      ` : ""}
      <h3>${escapeHTML(p.name)}</h3>
      <p>Category: ${escapeHTML(p.category || "-")}</p>
      <p>Price: ${money(p.price)} | Stock: ${escapeHTML(p.stock ?? 0)}
        ${escapeHTML(p.unit || "")}</p>
      <p class="muted">${p.active === false ? "Unavailable" : "Available"}</p>
      <button type="button" data-edit-product="${escapeHTML(p.id)}">Edit</button>
      <button type="button" class="secondary"
        data-toggle-product="${escapeHTML(p.id)}">
        ${p.active === false ? "Enable" : "Disable"}
      </button>
      <button type="button" class="danger"
        data-delete-product="${escapeHTML(p.id)}">Delete</button>
    </div>
  `).join("");
}

function updateCategoryOptions() {
  const datalist = $("categoryOptions");
  if (!datalist) return;

  datalist.innerHTML = cachedCategories
    .filter((c) => c.active !== false)
    .map((c) => `<option value="${escapeHTML(c.name)}"></option>`)
    .join("");
}

async function saveProduct() {
  try {
    requireOwner();

    const name = $("pName")?.value.trim();
    const category = $("pCategory")?.value.trim();
    const price = Number($("pPrice")?.value);
    const stock = Number($("pStock")?.value);
    const unit = $("pUnit")?.value.trim();

    if (!name || !category || !unit) {
      throw new Error("Product Name, Category, Unit എന്നിവ നൽകുക.");
    }

    if (!Number.isFinite(price) || price < 0 ||
        !Number.isFinite(stock) || stock < 0) {
      throw new Error("ശരിയായ Price, Stock നൽകുക.");
    }

    message("productMsg", "Product Save ചെയ്യുന്നു...");

    let image = $("pImage")?.value.trim() || "";
    const file = $("pImageFile")?.files?.[0];

    if (file) image = await uploadProductPhoto(file);

    const product = {
      name,
      category,
      price,
      stock,
      unit,
      image,
      active: true,
      updatedAt: serverTimestamp()
    };

    if (editingProductId) {
      await updateDoc(doc(db, "products", editingProductId), product);
      editingProductId = null;
      message("productMsg", "Product വിജയകരമായി Update ചെയ്തു.");
    } else {
      product.createdAt = serverTimestamp();
      await addDoc(collection(db, "products"), product);
      message("productMsg", "പുതിയ Product ചേർത്തു.");
    }

    $("pName").value = "";
    $("pCategory").value = "";
    $("pPrice").value = "";
    $("pStock").value = "";
    $("pUnit").value = "";
    $("pImage").value = "";
    $("pImageFile").value = "";

    if ($("imagePreview")) {
      $("imagePreview").innerHTML =
        "<p class='muted'>Product image preview will appear here.</p>";
    }

    await loadProducts();

  } catch (error) {
    message("productMsg", error.message || "Product Save പരാജയപ്പെട്ടു.", true);
  }
}

function editProduct(id) {
  const product = cachedProducts.find((p) => p.id === id);
  if (!product) return;

  editingProductId = id;

  $("pName").value = product.name || "";
  $("pCategory").value = product.category || "";
  $("pPrice").value = product.price ?? "";
  $("pStock").value = product.stock ?? "";
  $("pUnit").value = product.unit || "";
  $("pImage").value = product.image || "";

  $("imagePreview").innerHTML = product.image
    ? `<img src="${escapeHTML(product.image)}"
        alt="Product" style="width:100%;max-height:190px;object-fit:contain">`
    : "<p class='muted'>No product image.</p>";

  $("adminProductsSection")?.scrollIntoView({ behavior: "smooth" });
  message("productMsg", "Product Edit ചെയ്യുന്നു. മാറ്റങ്ങൾ Save ചെയ്യുക.");
}

async function toggleProduct(id) {
  try {
    requireOwner();

    const product = cachedProducts.find((p) => p.id === id);
    if (!product) return;

    await updateDoc(doc(db, "products", id), {
      active: product.active === false,
      updatedAt: serverTimestamp()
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

/* =====================================
   CATEGORY MANAGEMENT
===================================== */

async function loadCategories() {
  requireOwner();

  const snapshot = await getDocs(collection(db, "categories"));

  cachedCategories = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  renderCategories();
  updateCategoryOptions();
}

function renderCategories() {
  const container = $("adminCategories");
  if (!container) return;

  if (!cachedCategories.length) {
    container.innerHTML = "<p class='muted'>Categories ഒന്നും ചേർത്തിട്ടില്ല.</p>";
    return;
  }

  container.innerHTML = cachedCategories.map((c) => `
    <div class="item-card">
      <strong>${escapeHTML(c.icon || "📦")}
        ${escapeHTML(c.name)}</strong>
      <p class="muted">${c.active === false ? "Inactive" : "Active"}</p>
      <button type="button" data-toggle-category="${escapeHTML(c.id)}">
        ${c.active === false ? "Activate" : "Deactivate"}
      </button>
      <button type="button" class="danger"
        data-delete-category="${escapeHTML(c.id)}">Delete</button>
    </div>
  `).join("");
}

async function addCategory() {
  try {
    requireOwner();

    const name = $("categoryName")?.value.trim();
    const icon = $("categoryIcon")?.value.trim() || "📦";

    if (!name) throw new Error("Category Name നൽകുക.");

    const exists = cachedCategories.some(
      (c) => String(c.name).toLowerCase() === name.toLowerCase()
    );

    if (exists) throw new Error("ഈ Category ഇതിനകം നിലവിലുണ്ട്.");

    await addDoc(collection(db, "categories"), {
      name,
      icon,
      active: true,
      createdAt: serverTimestamp()
    });

    $("categoryName").value = "";
    $("categoryIcon").value = "";

    message("categoryMsg", "Category ചേർത്തു.");
    await loadCategories();

  } catch (error) {
    message("categoryMsg", error.message, true);
  }
}

async function toggleCategory(id) {
  try {
    requireOwner();

    const category = cachedCategories.find((c) => c.id === id);
    if (!category) return;

    await updateDoc(doc(db, "categories", id), {
      active: category.active === false,
      updatedAt: serverTimestamp()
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

/* =====================================
   OFFER MANAGEMENT
===================================== */

async function loadOffers() {
  requireOwner();

  const snapshot = await getDocs(collection(db, "offers"));

  cachedOffers = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  renderOffers();
}

function renderOffers() {
  const container = $("adminOffers");
  if (!container) return;

  if (!cachedOffers.length) {
    container.innerHTML = "<p class='muted'>Offers ഒന്നും നിലവിലില്ല.</p>";
    return;
  }

  container.innerHTML = cachedOffers.map((offer) => `
    <div class="item-card">
      <h3>${escapeHTML(offer.name)}</h3>
      <p>Type: ${escapeHTML(offer.type || "-")}</p>
      <p>Value: ${escapeHTML(offer.value ?? 0)}</p>
      <p>Applies to: ${escapeHTML(offer.scope || "all")}</p>
      <p>Target: ${escapeHTML(offer.target || "-")}</p>
      <p>Status: ${offer.active ? "Active" : "Inactive"}</p>
      <button type="button" data-toggle-offer="${escapeHTML(offer.id)}">
        ${offer.active ? "Deactivate" : "Activate"}
      </button>
      <button type="button" class="danger"
        data-delete-offer="${escapeHTML(offer.id)}">Delete</button>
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
    const target = $("offerTarget")?.value.trim() || "";
    const start = $("offerStart")?.value || "";
    const end = $("offerEnd")?.value || "";
    const maxQuantity = Number($("offerMaxQuantity")?.value || 0);
    const active = $("offerActive")?.checked === true;

    if (!name) throw new Error("Offer Name നൽകുക.");

    if (!Number.isFinite(value) || value < 0) {
      throw new Error("ശരിയായ Offer Value നൽകുക.");
    }

    if (scope !== "all" && !target) {
      throw new Error("Target Category / Product നൽകുക.");
    }

    if (start && end && new Date(end) <= new Date(start)) {
      throw new Error("End Date, Start Date-ന് ശേഷമായിരിക്കണം.");
    }

    await addDoc(collection(db, "offers"), {
      name,
      type,
      value,
      scope,
      target,
      startAt: start ? new Date(start) : null,
      endAt: end ? new Date(end) : null,
      maxQuantity: maxQuantity || null,
      active,
      createdAt: serverTimestamp()
    });

    $("offerName").value = "";
    $("offerValue").value = "";
    $("offerTarget").value = "";
    $("offerStart").value = "";
    $("offerEnd").value = "";
    $("offerMaxQuantity").value = "";
    $("offerActive").checked = true;

    message("offerMsg", "Offer Save ചെയ്തു.");
    await loadOffers();

  } catch (error) {
    message("offerMsg", error.message, true);
  }
}

async function toggleOffer(id) {
  try {
    requireOwner();

    const offer = cachedOffers.find((o) => o.id === id);
    if (!offer) return;

    await updateDoc(doc(db, "offers", id), {
      active: !offer.active,
      updatedAt: serverTimestamp()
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

/* =====================================
   ORDER MANAGEMENT
===================================== */

function orderDate(order) {
  const date = order.createdAt?.toDate
    ? order.createdAt.toDate()
    : order.createdAt?.seconds
      ? new Date(order.createdAt.seconds * 1000)
      : null;

  return date ? date.toLocaleString("en-IN") : "Time unavailable";
}

function renderOrders() {
  const container = $("allOrders");
  if (!container) return;

  if (!cachedOrders.length) {
    container.innerHTML = "<p class='muted'>Orders ഒന്നും ലഭിച്ചിട്ടില്ല.</p>";
    return;
  }

  const statuses = [
    "placed",
    "confirmed",
    "preparing",
    "out_for_delivery",
    "delivered",
    "cancelled"
  ];

  container.innerHTML = cachedOrders.map((order) => {
    const items = Array.isArray(order.items) ? order.items : [];

    return `
      <div class="item-card">
        <h3>Order ${escapeHTML(order.orderCode || order.id)}</h3>
        <p><strong>Customer:</strong>
          ${escapeHTML(order.customerName || order.name || "-")}</p>
        <p><strong>Phone:</strong>
          ${escapeHTML(order.phone || order.customerPhone || "-")}</p>
        <p><strong>Date:</strong> ${escapeHTML(orderDate(order))}</p>
        <p><strong>Address:</strong>
          ${escapeHTML(order.address || order.deliveryAddress || "-")}</p>
        <p><strong>PIN Code:</strong>
          ${escapeHTML(order.pincode || order.pinCode || "-")}</p>
        <p><strong>Payment:</strong>
          ${escapeHTML(order.paymentMethod || order.payment || "-")}</p>
        <p><strong>Total:</strong> ${money(order.total)}</p>

        <p><strong>Items:</strong></p>
        ${items.map((item) => `
          <p class="muted">
            ${escapeHTML(item.name || item.productName || "Product")}
            × ${escapeHTML(item.quantity ?? item.qty ?? 1)}
          </p>
        `).join("")}

        <label>Status</label>
        <select data-order-status="${escapeHTML(order.id)}">
          ${statuses.map((status) => `
            <option value="${status}"
              ${order.status === status ? "selected" : ""}>
              ${status.replaceAll("_", " ")}
            </option>
          `).join("")}
        </select>

        <button type="button" data-save-order="${escapeHTML(order.id)}">
          Update Order Status
        </button>
      </div>
    `;
  }).join("");
}

async function loadOrders() {
  requireOwner();

  const snapshot = await getDocs(collection(db, "orders"));

  cachedOrders = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  cachedOrders.sort((a, b) => {
    const ta = a.createdAt?.seconds || 0;
    const tb = b.createdAt?.seconds || 0;
    return tb - ta;
  });

  renderOrders();
}

async function updateOrderStatus(id) {
  try {
    requireOwner();

    const select = document.querySelector(
      `[data-order-status="${CSS.escape(id)}"]`
    );

    if (!select) return;

    const newStatus = select.value;
    const order = cachedOrders.find((o) => o.id === id);

    if (!order) return;

    if (newStatus === "delivered" && order.status !== "delivered") {
      alert(
        "ശ്രദ്ധിക്കുക: Delivery OTP verification ഇതുവരെ ഈ Admin Panel-ൽ ബന്ധിപ്പിച്ചിട്ടില്ല. OTP പരിശോധിക്കാതെ Delivered ആക്കരുത്."
      );

      select.value = order.status || "placed";
      return;
    }

    if (newStatus === "cancelled" &&
        !confirm("ഈ Order Cancel ചെയ്യണോ?")) {
      select.value = order.status || "placed";
      return;
    }

    await updateDoc(doc(db, "orders", id), {
      status: newStatus,
      updatedAt: serverTimestamp()
    });

    await loadOrders();
    message("authMsg", "Order Status Update ചെയ്തു.");

  } catch (error) {
    setLoginMessage(error.message || "Order Update പരാജയപ്പെട്ടു.", true);
  }
}

/* =====================================
   EXISTING DELIVERY PARTNER APPROVAL
===================================== */

async function approvePartner() {
  try {
    requireOwner();

    const name = $("partnerName")?.value.trim();
    const email = $("partnerEmail")?.value.trim().toLowerCase();

    if (!name || !email || !email.includes("@")) {
      throw new Error("Partner Name, Registered Email ശരിയായി നൽകുക.");
    }

    await setDoc(doc(db, "partners", email), {
      name,
      email,
      approved: true,
      disabled: false,
      updatedAt: serverTimestamp(),
      approvedAt: serverTimestamp()
    }, { merge: true });

    $("partnerName").value = "";
    $("partnerEmail").value = "";

    message("partnerMsg", "Delivery Partner Approved.");
    await loadDeliveryStaff();

  } catch (error) {
    message("partnerMsg", error.message, true);
  }
}

/* =====================================
   DELIVERY STAFF MANAGEMENT
===================================== */

function staffStatus(staff) {
  if (staff.disabled === true) return "Disabled";
  if (staff.approved === true) return "Approved";
  return "Waiting for approval";
}

async function loadDeliveryStaff() {
  requireOwner();

  const container = $("deliveryStaffList");
  if (!container) return;

  const snapshot = await getDocs(collection(db, "partners"));

  cachedDeliveryStaff = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  renderDeliveryStaff();
}

function renderDeliveryStaff() {
  const container = $("deliveryStaffList");
  if (!container) return;

  if (!cachedDeliveryStaff.length) {
    container.innerHTML =
      "<p class='muted'>Delivery Staff ആരെയും ഇതുവരെ ചേർത്തിട്ടില്ല.</p>";
    return;
  }

  container.innerHTML = cachedDeliveryStaff.map((staff) => `
    <div class="item-card">
      <h3>🚚 ${escapeHTML(staff.name || "Name not provided")}</h3>
      <p><strong>Phone:</strong> ${escapeHTML(staff.phone || "-")}</p>
      <p><strong>Email:</strong> ${escapeHTML(staff.email || staff.id)}</p>
      <p><strong>Vehicle:</strong> ${escapeHTML(staff.vehicle || "-")}</p>
      <p><strong>Licence:</strong> ${escapeHTML(staff.licence || "-")}</p>
      <p><strong>Status:</strong> ${escapeHTML(staffStatus(staff))}</p>

      ${staff.approved !== true ? `
        <button type="button" data-staff-action="approve"
          data-staff-id="${escapeHTML(staff.id)}">Approve Staff</button>
      ` : ""}

      ${staff.disabled === true ? `
        <button type="button" data-staff-action="enable"
          data-staff-id="${escapeHTML(staff.id)}">Enable Staff</button>
      ` : `
        <button type="button" class="secondary"
          data-staff-action="disable"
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

    if (!email.includes("@")) {
      throw new Error("ശരിയായ Email നൽകുക.");
    }

    const existing = cachedDeliveryStaff.find((item) => item.id === email);

    await setDoc(doc(db, "partners", email), {
      name,
      phone,
      email,
      vehicle,
      licence,
      approved: existing?.approved === true,
      disabled: existing?.disabled === true,
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp()
    }, { merge: true });

    $("staffName").value = "";
    $("staffPhone").value = "";
    $("staffEmail").value = "";
    $("staffVehicle").value = "";
    $("staffLicence").value = "";

    message(
      "staffMessage",
      "Delivery Staff വിവരങ്ങൾ ചേർത്തു. ഇനി Approve ചെയ്യാം."
    );

    await loadDeliveryStaff();

  } catch (error) {
    message("staffMessage", error.message || "Staff Save പരാജയപ്പെട്ടു.", true);
  }
}

async function changeDeliveryStaffStatus(email, action) {
  try {
    requireOwner();

    const staff = cachedDeliveryStaff.find((item) => item.id === email);

    if (!staff) {
      throw new Error("Delivery Staff വിവരങ്ങൾ കണ്ടെത്താനായില്ല.");
    }

    const staffRef = doc(db, "partners", email);

    if (action === "approve") {
      await updateDoc(staffRef, {
        approved: true,
        disabled: false,
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

    } else if (action === "disable") {
      if (!confirm("ഈ Delivery Staff അക്കൗണ്ട് Disable ചെയ്യണോ?")) return;

      await updateDoc(staffRef, {
        disabled: true,
        updatedAt: serverTimestamp()
      });

    } else if (action === "enable") {
      await updateDoc(staffRef, {
        disabled: false,
        updatedAt: serverTimestamp()
      });
    }

    message("staffMessage", "Delivery Staff Status Update ചെയ്തു.");
    await loadDeliveryStaff();

  } catch (error) {
    message("staffMessage", error.message || "Status Update പരാജയപ്പെട്ടു.", true);
  }
}

/* =====================================
   DASHBOARD
===================================== */

async function loadDashboard() {
  await Promise.all([
    loadProducts(),
    loadCategories(),
    loadOffers(),
    loadOrders(),
    loadDeliveryStaff()
  ]);
}

/* =====================================
   EVENT HANDLERS
===================================== */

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
      setLoginMessage(error.message || "Login പരാജയപ്പെട്ടു.", true);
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
  $("approvePartner")?.addEventListener("click", approvePartner);
  $("saveDeliveryStaff")?.addEventListener("click", saveDeliveryStaff);

  $("deliveryStaffList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-staff-action]");
    if (!button) return;

    changeDeliveryStaffStatus(
      button.dataset.staffId,
      button.dataset.staffAction
    );
  });

  $("adminProducts")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-product]");
    const toggle = event.target.closest("[data-toggle-product]");
    const remove = event.target.closest("[data-delete-product]");

    if (edit) editProduct(edit.dataset.editProduct);
    if (toggle) toggleProduct(toggle.dataset.toggleProduct);
    if (remove) deleteProduct(remove.dataset.deleteProduct);
  });

  $("adminCategories")?.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-toggle-category]");
    const remove = event.target.closest("[data-delete-category]");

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
    const button = event.target.closest("[data-save-order]");
    if (button) updateOrderStatus(button.dataset.saveOrder);
  });

  $("signoutBottom")?.addEventListener("click", async () => {
    await signOut(auth);
  });

  setupImagePreview();
}

/* =====================================
   AUTH STATE
===================================== */

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  const login = $("adminLogin");
  const area = $("adminArea");

  if (!user) {
    if (login) login.hidden = false;
    if (area) area.hidden = true;

    setLoginMessage("Please sign in.");
    return;
  }

  if (user.uid !== OWNER_UID) {
    await signOut(auth);

    if (login) login.hidden = false;
    if (area) area.hidden = true;

    setLoginMessage("Unauthorized account. Owner access only.", true);
    return;
  }

  if (login) login.hidden = true;
  if (area) area.hidden = false;

  try {
    await loadDashboard();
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
