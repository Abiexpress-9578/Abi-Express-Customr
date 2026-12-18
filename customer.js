
import {
  auth,
  db,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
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
let cart = {};

let customerLocation = {
  latitude: null,
  longitude: null,
  accuracy: null
};

// Create GPS location button automatically
const addressField = el("address");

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

// GPS LOCATION
locationButton.onclick = () => {
  if (!navigator.geolocation) {
    locationMessage.textContent =
      "Location is not supported by this browser.";
    return;
  }

  locationButton.disabled = true;
  locationButton.textContent = "Getting your location...";

  navigator.geolocation.getCurrentPosition(
    (position) => {
      customerLocation.latitude = position.coords.latitude;
      customerLocation.longitude = position.coords.longitude;
      customerLocation.accuracy = position.coords.accuracy;

      locationMessage.textContent =
        "✅ Location captured successfully!";

      locationButton.textContent = "📍 Location Captured";
      locationButton.disabled = false;
    },

    (error) => {
      let errorMessage = "Could not get your location.";

      if (error.code === 1) {
        errorMessage =
          "Please allow location permission in your browser.";
      } else if (error.code === 2) {
        errorMessage =
          "Location unavailable. Please try again.";
      } else if (error.code === 3) {
        errorMessage =
          "Location request timed out. Please try again.";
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

// SIGN UP
el("signup").onclick = async () => {
  try {
    await createUserWithEmailAndPassword(
      auth,
      el("email").value.trim(),
      el("password").value
    );

    msg("authMsg", "Account created successfully!");
  } catch (e) {
    msg("authMsg", e.message, true);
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
  } catch (e) {
    msg("authMsg", e.message, true);
  }
};

// SIGN OUT
el("signout").onclick = async () => {
  try {
    await signOut(auth);
  } catch (e) {
    msg("authMsg", e.message, true);
  }
};

// AUTH STATE
onAuthStateChanged(auth, (u) => {
  user = u;

  msg(
    "authMsg",
    u ? `Signed in: ${u.email}` : "Please sign in."
  );

  loadOrders();
});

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

// LOAD PRODUCTS
async function loadProducts() {
  try {
    const snapshot = await getDocs(
      collection(db, "products")
    );

    products = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(p => p.active !== false);

    renderProducts();

  } catch (e) {
    el("products").textContent =
      "Products could not be loaded. Please check Firebase setup.";
  }
}

// DISPLAY PRODUCTS
function renderProducts() {
  const term = (
    el("search").value || ""
  ).toLowerCase();

  const list = products.filter(p =>
    (p.name || "").toLowerCase().includes(term)
  );

  el("products").innerHTML = list.length
    ? list.map(p => `
      <article class="product">
        <div class="product-photo">
          ${p.image
            ? `<img src="${safe(p.image)}" alt="">`
            : "🥬"}
        </div>

        <h3>${safe(p.name)}</h3>
        <p>${safe(p.category || "")}</p>

        <strong>
          ${money(p.price)} / ${safe(p.unit || "unit")}
        </strong>

        <p class="muted">
          Stock: ${Number(p.stock || 0)}
        </p>

        <button
          data-add="${safe(p.id)}"
          ${Number(p.stock || 0) <= 0 ? "disabled" : ""}>
          Add to Cart
        </button>
      </article>
    `).join("")
    : "<p>No products available yet.</p>";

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
    .filter(x => x.product);

  el("cart").innerHTML = items.length
    ? items.map(({ product, quantity }) => `
      <div class="cart-row">
        <span>
          ${safe(product.name)} × ${quantity}
        </span>

        <span>
          ${money(Number(product.price || 0) * quantity)}
          <button class="tiny" data-remove="${safe(product.id)}">
            −
          </button>
        </span>
      </div>
    `).join("")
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
    (sum, x) =>
      sum + Number(x.product.price || 0) * x.quantity,
    0
  );

  el("cartTotal").textContent = money(total);
}

// SEARCH
el("search").oninput = renderProducts;

// PLACE ORDER
el("placeOrder").onclick = async () => {
  try {
    if (!user) {
      throw Error("Please sign in first.");
    }

    const items = Object.entries(cart).map(
      ([id, quantity]) => {
        const p = products.find(x => x.id === id);

        if (!p) {
          throw Error("A selected product is unavailable.");
        }

        if (quantity > Number(p.stock || 0)) {
          throw Error(
            `Insufficient stock for ${p.name}.`
          );
        }

        return {
          productId: id,
          name: p.name,
          price: Number(p.price),
          quantity,
          unit: p.unit || "unit"
        };
      }
    );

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
      (sum, item) =>
        sum + item.price * item.quantity,
      0
    );

    const orderData = {
      customerUid: user.uid,
      customerEmail: user.email,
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

      mapsUrl:
        customerLocation.latitude !== null
          ? `https://www.google.com/maps?q=${customerLocation.latitude},${customerLocation.longitude}`
          : null,

      createdAt: serverTimestamp()
    };

    await addDoc(
      collection(db, "orders"),
      orderData
    );

    cart = {};
    renderCart();

    customerLocation = {
      latitude: null,
      longitude: null,
      accuracy: null
    };

    locationMessage.textContent =
      "Location not selected yet.";

    locationButton.textContent =
      "📍 Use My Current Location";

    msg(
      "orderMsg",
      "✅ Order placed successfully!"
    );

    await loadOrders();

  } catch (e) {
    msg("orderMsg", e.message, true);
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
                    .map(i => i.name + " × " + i.quantity)
                    .join(", ")
                )}
              </p>

              ${mapLink}
            </article>
          `;
        }).join("");

  } catch (e) {
    el("myOrders").textContent = e.message;
  }
}

// START APP
loadProducts();
