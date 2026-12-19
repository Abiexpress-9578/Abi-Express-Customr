
import {
  auth,
  db,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  el,
  msg,
  money,
  statusLabel
} from "./common.js";

let user = null;
let products = [];
let categories = [];
let offers = [];
let cart = {};
let selectedCategory = "all";

let customerLocation = {
  latitude: null,
  longitude: null,
  accuracy: null
};

// PHONE OTP LOGIN
let recaptchaVerifier = null;
let confirmationResult = null;

function normalizePhoneNumber(raw) {
  const compact = String(raw || "").replace(/[\s()-]/g, "");

  if (/^\d{10}$/.test(compact)) {
    return "+91" + compact;
  }

  if (/^91\d{10}$/.test(compact)) {
    return "+" + compact;
  }

  if (/^\+[1-9]\d{7,14}$/.test(compact)) {
    return compact;
  }

  throw new Error(
    "Enter a valid 10-digit mobile number."
  );
}

function resetRecaptcha() {
  if (recaptchaVerifier) {
    try {
      recaptchaVerifier.clear();
    } catch (error) {
      console.log("reCAPTCHA reset:", error);
    }

    recaptchaVerifier = null;
  }
}

function getRecaptchaVerifier() {
  if (!recaptchaVerifier) {
    recaptchaVerifier = new RecaptchaVerifier(
      auth,
      "recaptcha-container",
      {
        size: "normal",
        callback: () => {
          msg("phoneAuthMsg", "Verification completed. You can send OTP.");
        },
        "expired-callback": () => {
          msg(
            "phoneAuthMsg",
            "Verification expired. Please verify again.",
            true
          );
        }
      }
    );
  }

  return recaptchaVerifier;
}

// SEND OTP
const sendOtpButton = el("sendOtp");

if (sendOtpButton) {
  sendOtpButton.onclick = async () => {
    try {
      const phoneNumber = normalizePhoneNumber(
        el("phoneLogin").value
      );

      sendOtpButton.disabled = true;
      msg("phoneAuthMsg", "Please complete the verification.");

      const verifier = getRecaptchaVerifier();

      await verifier.render();

      confirmationResult = await signInWithPhoneNumber(
        auth,
        phoneNumber,
        verifier
      );

      el("otpSection").hidden = false;
      el("otpCode").value = "";

      msg(
        "phoneAuthMsg",
        "OTP request successful. Enter the 6-digit OTP."
      );

    } catch (error) {
      confirmationResult = null;
      resetRecaptcha();

      msg(
        "phoneAuthMsg",
        error.message || "Could not send OTP. Please try again.",
        true
      );

    } finally {
      sendOtpButton.disabled = false;
    }
  };
}

// VERIFY OTP
const verifyOtpButton = el("verifyOtp");

if (verifyOtpButton) {
  verifyOtpButton.onclick = async () => {
    try {
      if (!confirmationResult) {
        throw new Error("Please send OTP first.");
      }

      const otp = el("otpCode").value.trim();

      if (!/^\d{6}$/.test(otp)) {
        throw new Error("Enter the correct 6-digit OTP.");
      }

      verifyOtpButton.disabled = true;

      const result = await confirmationResult.confirm(otp);

      user = result.user;

      msg(
        "phoneAuthMsg",
        "✅ Phone number verified. Login successful!"
      );

      confirmationResult = null;

    } catch (error) {
      msg(
        "phoneAuthMsg",
        error.message || "OTP verification failed.",
        true
      );

    } finally {
      verifyOtpButton.disabled = false;
    }
  };
}

// HTML SAFETY
function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// SAFE PRODUCT IMAGE
function safeImage(url) {
  const value = String(url || "");

  if (value.startsWith("https://") || value.startsWith("http://")) {
    return safe(value);
  }

  return "";
}

// SEARCH TEXT NORMALIZATION
function normalizeSearch(value) {
  return String(value || "")
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

// GET PRODUCT SEARCH WORDS
function getProductSearchText(product) {
  const fields = [
    product.name,
    product.nameMl,
    product.nameTa,
    product.nameEn,
    product.category,
    product.categoryMl,
    product.categoryTa,
    product.categoryEn,
    product.aliases,
    product.searchTerms,
    product.keywords
  ];

  return fields
    .flat(Infinity)
    .filter(Boolean)
    .map(normalizeSearch)
    .join(" ");
}

// DATE CONVERSION
function dateValue(value) {
  if (!value) return null;

  if (typeof value.toDate === "function") {
    return value.toDate();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// CHECK OFFER DATE
function offerIsActive(offer) {
  if (offer.active !== true) return false;

  const now = new Date();
  const start = dateValue(offer.startAt);
  const end = dateValue(offer.endAt);

  if (start && now < start) return false;
  if (end && now > end) return false;

  return true;
}

// CHECK WHETHER OFFER MATCHES PRODUCT
function offerMatchesProduct(offer, product) {
  if (!offerIsActive(offer)) return false;

  const scope = offer.scope || "all";
  const target = String(offer.target || "").trim().toLowerCase();

  if (scope === "all") return true;

  if (scope === "category") {
    return String(product.category || "").trim().toLowerCase() === target;
  }

  if (scope === "product") {
    return (
      String(product.id).toLowerCase() === target ||
      String(product.name || "").trim().toLowerCase() === target
    );
  }

  return false;
}

// CALCULATE OFFER DISCOUNT
function calculateDiscount(offer, product, quantity) {
  const price = Number(product.price || 0);
  const maxQuantity = Number(offer.maxQuantity || 0);

  const eligibleQuantity = maxQuantity > 0
    ? Math.min(quantity, maxQuantity)
    : quantity;

  let discountPerUnit = 0;

  if (offer.type === "percentage") {
    discountPerUnit =
      price * Number(offer.value || 0) / 100;
  } else if (offer.type === "fixed") {
    discountPerUnit = Number(offer.value || 0);
  } else {
    return 0;
  }

  discountPerUnit = Math.min(price, Math.max(0, discountPerUnit));

  return discountPerUnit * eligibleQuantity;
}

// FIND BEST OFFER FOR PRODUCT
function getBestOffer(product, quantity = 1) {
  const matching = offers.filter(offer =>
    offerMatchesProduct(offer, product)
  );

  let best = null;
  let bestDiscount = 0;

  matching.forEach(offer => {
    const discount = calculateDiscount(
      offer,
      product,
      quantity
    );

    if (discount > bestDiscount) {
      bestDiscount = discount;
      best = offer;
    }
  });

  return best;
}

// PRODUCT TOTAL AFTER OFFER
function productTotal(product, quantity) {
  const regularTotal =
    Number(product.price || 0) * quantity;

  const offer = getBestOffer(product, quantity);

  if (!offer) return regularTotal;

  return Math.max(
    0,
    regularTotal - calculateDiscount(offer, product, quantity)
  );
}

// GPS LOCATION
const addressField = el("address");

if (addressField && addressField.parentNode) {
  const locationButton = document.createElement("button");
  locationButton.type = "button";
  locationButton.textContent = "📍 Use My Current Location";
  locationButton.style.margin = "8px 0";
  locationButton.style.width = "100%";

  const locationMessage = document.createElement("p");
  locationMessage.className = "muted";
  locationMessage.textContent = "Location not selected yet.";

  addressField.parentNode.insertBefore(locationButton, addressField);
  addressField.insertAdjacentElement("afterend", locationMessage);

  locationButton.onclick = () => {
    if (!navigator.geolocation) {
      locationMessage.textContent =
        "Location is not supported by this browser.";
      return;
    }

    locationButton.disabled = true;
    locationButton.textContent = "Getting your location...";

    navigator.geolocation.getCurrentPosition(
      position => {
        customerLocation.latitude = position.coords.latitude;
        customerLocation.longitude = position.coords.longitude;
        customerLocation.accuracy = position.coords.accuracy;

        locationMessage.textContent =
          "✅ Location captured successfully!";

        locationButton.textContent = "📍 Location Captured";
        locationButton.disabled = false;
      },
      error => {
        let errorMessage = "Could not get your location.";

        if (error.code === 1) {
          errorMessage = "Please allow location permission in your browser.";
        } else if (error.code === 2) {
          errorMessage = "Location unavailable. Please try again.";
        } else if (error.code === 3) {
          errorMessage = "Location request timed out. Please try again.";
        }

        locationMessage.textContent = errorMessage;
        locationButton.textContent = "📍 Try Again";
        locationButton.disabled = false;
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }
    );
  };

  // Keep references for resetting location after an order
  window.abiLocationMessage = locationMessage;
  window.abiLocationButton = locationButton;
}

// SIGN UP
el("signup").onclick = async () => {
  try {
    await createUserWithEmailAndPassword(
      auth,
      el("email").value.trim(),
      el("password").value
    );

    msg("authMsg", "Account created successfully!");
  } catch (error) {
    msg("authMsg", error.message, true);
  }
};

// SIGN IN
el("signin").onclick = async () => {
  try {
    await signInWithEmailAndPassword(
      auth,
      el("email").value.trim(),
      el("password").value
    );

    msg("authMsg", "Signed in successfully!");
  } catch (error) {
    msg("authMsg", error.message, true);
  }
};

// SIGN OUT
el("signout").onclick = async () => {
  try {
    await signOut(auth);
    confirmationResult = null;

    if (el("otpSection")) {
      el("otpSection").hidden = true;
    }

    msg("phoneAuthMsg", "You have signed out.");
  } catch (error) {
    msg("authMsg", error.message, true);
  }
};

// AUTH STATE
onAuthStateChanged(auth, userAccount => {
  user = userAccount;

  const displayName = user
    ? (user.phoneNumber || user.email || "Customer")
    : null;

  msg(
    "authMsg",
    user ? `Signed in: ${displayName}` : "Please sign in."
  );

  // Fill delivery phone number after phone login if blank
  if (user && user.phoneNumber && el("phone")) {
    if (!el("phone").value.trim()) {
      el("phone").value = user.phoneNumber;
    }
  }

  loadOrders();
});

// LOAD PRODUCTS
async function loadProducts() {
  try {
    const snapshot = await getDocs(collection(db, "products"));

    products = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(p => p.active !== false);

    renderProducts();
    renderCart();

  } catch (error) {
    el("products").textContent =
      "Products could not be loaded. Please check Firebase setup.";
  }
}

// LOAD CATEGORIES
async function loadCategories() {
  try {
    const snapshot = await getDocs(collection(db, "categories"));

    categories = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(category => category.active !== false);

    renderCategories();

  } catch (error) {
    el("categories").textContent =
      "Categories could not be loaded.";
  }
}

// DISPLAY CATEGORIES
function renderCategories() {
  const box = el("categories");

  const allButton = `
    <button class="category ${selectedCategory === "all" ? "active" : ""}"
      data-category="all">
      <span>🛍️</span>All Products
    </button>
  `;

  const categoryButtons = categories.map(category => `
    <button
      class="category ${selectedCategory === category.name ? "active" : ""}"
      data-category="${safe(category.name)}">
      <span>${safe(category.icon || "🛒")}</span>
      ${safe(category.name)}
    </button>
  `).join("");

  box.innerHTML = allButton + categoryButtons;

  box.querySelectorAll("[data-category]").forEach(button => {
    button.onclick = () => {
      selectedCategory = button.dataset.category;
      renderCategories();
      renderProducts();
    };
  });
}

// LOAD OFFERS
async function loadOffers() {
  try {
    const snapshot = await getDocs(collection(db, "offers"));

    offers = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(offerIsActive);

    renderOffers();
    renderProducts();
    renderCart();

  } catch (error) {
    el("offers").textContent =
      "Offers could not be loaded.";
  }
}

// DISPLAY OFFERS
function renderOffers() {
  const box = el("offers");

  if (!offers.length) {
    box.innerHTML = "<p class='muted'>No active offers right now.</p>";
    return;
  }

  box.innerHTML = offers.map(offer => {
    let discountText = "Special offer";

    if (offer.type === "percentage") {
      discountText = Number(offer.value || 0) + "% OFF";
    } else if (offer.type === "fixed") {
      discountText = money(offer.value) + " OFF";
    } else if (offer.type === "free_delivery") {
      discountText = "FREE DELIVERY";
    }

    let scopeText = "All products";

    if (offer.scope === "category") {
      scopeText = "Category: " + (offer.target || "");
    } else if (offer.scope === "product") {
      scopeText = "Product: " + (offer.target || "");
    }

    const end = dateValue(offer.endAt);

    return `
      <article class="offer-card">
        <h3>🎉 ${safe(offer.name || "Special Offer")}</h3>
        <strong>${safe(discountText)}</strong>
        <p>${safe(scopeText)}</p>
        ${end ? `<p>Valid until: ${safe(end.toLocaleString())}</p>` : ""}
      </article>
    `;
  }).join("");
}

// DISPLAY PRODUCTS
function renderProducts() {
  const term = normalizeSearch(el("search").value);

  const list = products.filter(product => {
    const searchableText = getProductSearchText(product);

    const matchesSearch =
      !term || searchableText.includes(term);

    const matchesCategory =
      selectedCategory === "all" ||
      String(product.category || "").toLowerCase() ===
      selectedCategory.toLowerCase();

    return matchesSearch && matchesCategory;
  });

  el("products").innerHTML = list.length
    ? list.map(product => {
        const image = safeImage(product.image);
        const offer = getBestOffer(product, 1);
        const price = Number(product.price || 0);

        const priceHTML = offer
          ? `
            <strong>
              <span class="old-price">${money(price)}</span>
              <span class="offer-price">${money(productTotal(product, 1))}</span>
            </strong>
            <p class="offer-price">🎉 ${safe(offer.name || "Special Offer")}</p>
          `
          : `<strong>${money(price)} / ${safe(product.unit || "unit")}</strong>`;

        return `
          <article class="product">
            <div class="product-photo">
              ${image ? `<img src="${image}" alt="${safe(product.name)}">` : "🥬"}
            </div>

            <h3>${safe(product.name)}</h3>
            <p>${safe(product.category || "")}</p>

            ${priceHTML}

            <p class="muted">
              Stock: ${Number(product.stock || 0)}
            </p>

            <button
              data-add="${safe(product.id)}"
              ${Number(product.stock || 0) <= 0 ? "disabled" : ""}>
              Add to Cart
            </button>
          </article>
        `;
      }).join("")
    : "<p>Product Not Available.</p>";

  document.querySelectorAll("[data-add]").forEach(button => {
    button.onclick = () => {
      const product = products.find(
        p => p.id === button.dataset.add
      );

      if (!product) return;

      const currentQuantity = cart[product.id] || 0;

      if (currentQuantity >= Number(product.stock || 0)) {
        alert("Available stock limit reached.");
        return;
      }

      cart[product.id] = currentQuantity + 1;
      renderCart();
    };
  });
}

// RENDER CART
function renderCart() {
  const items = Object.entries(cart)
    .map(([id, quantity]) => ({
      product: products.find(p => p.id === id),
      quantity
    }))
    .filter(item => item.product);

  el("cart").innerHTML = items.length
    ? items.map(({ product, quantity }) => {
        const regularTotal = Number(product.price || 0) * quantity;
        const finalTotal = productTotal(product, quantity);
        const offer = getBestOffer(product, quantity);

        return `
          <div class="cart-row">
            <span>
              ${safe(product.name)} × ${quantity}
              ${offer ? `<br><small class="offer-price">Offer applied</small>` : ""}
            </span>

            <span>
              ${offer
                ? `<span class="old-price">${money(regularTotal)}</span>`
                : ""}
              ${money(finalTotal)}
              <button class="tiny" data-remove="${safe(product.id)}">−</button>
            </span>
          </div>
        `;
      }).join("")
    : "<p class='muted'>Cart is empty.</p>";

  document.querySelectorAll("[data-remove]").forEach(button => {
    button.onclick = () => {
      const id = button.dataset.remove;

      cart[id]--;

      if (cart[id] <= 0) {
        delete cart[id];
      }

      renderCart();
    };
  });

  const total = items.reduce(
    (sum, item) =>
      sum + productTotal(item.product, item.quantity),
    0
  );

  el("cartTotal").textContent = money(total);
}

// NORMAL SEARCH
el("search").oninput = renderProducts;

// VOICE SEARCH
const voiceButton = document.getElementById("voiceSearch");
const voiceLanguage = document.getElementById("voiceLanguage");
const voiceMessage = document.getElementById("voiceMessage");

const SpeechRecognition =
  window.SpeechRecognition ||
  window.webkitSpeechRecognition;

if (voiceButton && voiceLanguage && voiceMessage && SpeechRecognition) {
  const recognition = new SpeechRecognition();

  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 3;

  recognition.onstart = () => {
    voiceButton.disabled = true;
    voiceButton.textContent = "🎙️";
    voiceMessage.textContent = "Listening... Speak now.";
  };

  recognition.onresult = event => {
    const spokenText = event.results[0][0].transcript;

    el("search").value = spokenText;
    renderProducts();

    voiceMessage.textContent = "You said: " + spokenText;
  };

  recognition.onerror = event => {
    if (event.error === "not-allowed") {
      voiceMessage.textContent =
        "Please allow microphone permission.";
    } else if (event.error === "no-speech") {
      voiceMessage.textContent =
        "No speech detected. Please try again.";
    } else {
      voiceMessage.textContent =
        "Voice search error: " + event.error;
    }
  };

  recognition.onend = () => {
    voiceButton.disabled = false;
    voiceButton.textContent = "🎤";
  };

  voiceButton.onclick = () => {
    try {
      recognition.lang = voiceLanguage.value;
      recognition.start();
    } catch (error) {
      voiceMessage.textContent =
        "Please try voice search again.";
      voiceButton.disabled = false;
    }
  };

} else if (voiceButton) {
  voiceButton.disabled = true;

  if (voiceMessage) {
    voiceMessage.textContent =
      "Voice search is not supported in this browser. Please use Chrome.";
  }
}

// PLACE ORDER
el("placeOrder").onclick = async () => {
  try {
    if (!user) {
      throw Error("Please sign in first.");
    }

    const items = Object.entries(cart).map(([id, quantity]) => {
      const product = products.find(p => p.id === id);

      if (!product) {
        throw Error("A selected product is unavailable.");
      }

      if (quantity > Number(product.stock || 0)) {
        throw Error(`Insufficient stock for ${product.name}.`);
      }

      const offer = getBestOffer(product, quantity);
      const regularTotal = Number(product.price || 0) * quantity;
      const finalTotal = productTotal(product, quantity);

      return {
        productId: id,
        name: product.name,
        price: Number(product.price || 0),
        quantity,
        unit: product.unit || "unit",
        offerName: offer ? offer.name || "Special Offer" : null,
        discount: regularTotal - finalTotal,
        finalTotal
      };
    });

    if (!items.length) {
      throw Error("Your cart is empty.");
    }

    const name = el("customerName").value.trim();
    const phone = el("phone").value.trim();
    const address = el("address").value.trim();

    if (!name || !phone || !address) {
      throw Error(
        "Enter your name, phone number and delivery address."
      );
    }

    const total = items.reduce(
      (sum, item) => sum + item.finalTotal,
      0
    );

    const orderData = {
      customerUid: user.uid,
      customerEmail: user.email || null,
      customerName: name,
      phone,
      address,
      pincode: el("pincode").value.trim(),
      payment: el("payment").value,
      items,
      total,
      status: "placed",
      partnerUid: null,
      latitude: customerLocation.latitude,
      longitude: customerLocation.longitude,
      locationAccuracy: customerLocation.accuracy,

      mapsUrl: customerLocation.latitude !== null
        ? `https://www.google.com/maps?q=${customerLocation.latitude},${customerLocation.longitude}`
        : null,

      createdAt: serverTimestamp()
    };

    await addDoc(collection(db, "orders"), orderData);

    cart = {};
    renderCart();

    customerLocation = {
      latitude: null,
      longitude: null,
      accuracy: null
    };

    if (window.abiLocationMessage) {
      window.abiLocationMessage.textContent =
        "Location not selected yet.";
    }

    if (window.abiLocationButton) {
      window.abiLocationButton.textContent =
        "📍 Use My Current Location";
    }

    msg("orderMsg", "✅ Order placed successfully!");

    await loadOrders();

  } catch (error) {
    msg("orderMsg", error.message, true);
  }
};

// LOAD CUSTOMER ORDERS
async function loadOrders() {
  if (!user) {
    el("myOrders").textContent =
      "Sign in to view your orders.";
    return;
  }

  try {
    const snapshot = await getDocs(
      query(
        collection(db, "orders"),
        where("customerUid", "==", user.uid)
      )
    );

    el("myOrders").innerHTML = snapshot.empty
      ? "<p>No orders yet.</p>"
      : snapshot.docs.map(d => {
          const order = d.data();

          const mapLink = order.mapsUrl
            ? `<p>
                <a href="${safe(order.mapsUrl)}"
                   target="_blank"
                   rel="noopener">
                   📍 View Delivery Location
                </a>
              </p>`
            : "";

          return `
            <article class="order">
              <b>Order ${safe(d.id.slice(0, 7))}</b>

              <span class="status">
                ${safe(statusLabel(order.status))}
              </span>

              <p>${money(order.total)}</p>

              <p>
                ${safe(
                  (order.items || [])
                    .map(item => item.name + " × " + item.quantity)
                    .join(", ")
                )}
              </p>

              ${mapLink}
            </article>
          `;
        }).join("");

  } catch (error) {
    el("myOrders").textContent = error.message;
  }
}

// START APP
loadProducts();
loadCategories();
loadOffers();
