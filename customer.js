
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

el("signup").onclick = async () => {
  try {
    await createUserWithEmailAndPassword(
      auth,
      el("email").value,
      el("password").value
    );
    msg("authMsg", "Account created successfully!");
  } catch (e) {
    msg("authMsg", e.message, true);
  }
};

el("signin").onclick = async () => {
  try {
    await signInWithEmailAndPassword(
      auth,
      el("email").value,
      el("password").value
    );
    msg("authMsg", "Signed in successfully!");
  } catch (e) {
    msg("authMsg", e.message, true);
  }
};

el("signout").onclick = () => signOut(auth);

onAuthStateChanged(auth, (u) => {
  user = u;
  msg("authMsg", u ? `Signed in: ${u.email}` : "Please sign in.");
  loadOrders();
});

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

async function loadProducts() {
  try {
    const snapshot = await getDocs(collection(db, "products"));

    products = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(p => p.active !== false);

    renderProducts();
  } catch (e) {
    el("products").textContent =
      "Products will appear after Firebase setup.";
  }
}

function renderProducts() {
  const term = (el("search").value || "").toLowerCase();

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
        <strong>${money(p.price)} / ${safe(p.unit || "unit")}</strong>
        <p class="muted">Stock: ${Number(p.stock || 0)}</p>
        <button data-add="${p.id}"
          ${Number(p.stock || 0) <= 0 ? "disabled" : ""}>
          Add to cart
        </button>
      </article>
    `).join("")
    : "<p>No products available yet.</p>";

  document.querySelectorAll("[data-add]").forEach(button => {
    button.onclick = () => {
      const product = products.find(p => p.id === button.dataset.add);
      cart[product.id] = (cart[product.id] || 0) + 1;
      renderCart();
    };
  });
}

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
        <span>${safe(product.name)} × ${quantity}</span>
        <span>
          ${money(product.price * quantity)}
          <button class="tiny" data-remove="${product.id}">−</button>
        </span>
      </div>
    `).join("")
    : "<p class='muted'>Cart is empty.</p>";

  document.querySelectorAll("[data-remove]").forEach(button => {
    button.onclick = () => {
      const id = button.dataset.remove;
      cart[id]--;
      if (cart[id] <= 0) delete cart[id];
      renderCart();
    };
  });

  const total = items.reduce(
    (sum, x) => sum + Number(x.product.price || 0) * x.quantity,
    0
  );

  el("cartTotal").textContent = money(total);
}

el("search").oninput = renderProducts;

el("placeOrder").onclick = async () => {
  try {
    if (!user) throw Error("Please sign in first.");

    const items = Object.entries(cart).map(([id, quantity]) => {
      const p = products.find(x => x.id === id);
      return {
        productId: id,
        name: p.name,
        price: Number(p.price),
        quantity,
        unit: p.unit || "unit"
      };
    });

    if (!items.length) throw Error("Cart is empty.");

    const name = el("customerName").value.trim();
    const phone = el("phone").value.trim();
    const address = el("address").value.trim();

    if (!name || !phone || !address) {
      throw Error("Enter your name, phone and address.");
    }

    const total = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    await addDoc(collection(db, "orders"), {
      customerUid: user.uid,
      customerEmail: user.email,
      customerName: name,
      phone,
      address,
      pincode: el("pincode").value,
      payment: el("payment").value,
      items,
      total,
      status: "placed",
      createdAt: serverTimestamp(),
      partnerUid: null
    });

    cart = {};
    renderCart();
    msg("orderMsg", "Order placed successfully!");
    loadOrders();

  } catch (e) {
    msg("orderMsg", e.message, true);
  }
};

async function loadOrders() {
  if (!user) {
    el("myOrders").textContent = "Sign in to view orders.";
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

          return `
            <article class="order">
              <b>Order ${d.id.slice(0, 7)}</b>
              <span class="status">
                ${statusLabel(order.status)}
              </span>
              <p>${money(order.total)}</p>
              <p>${safe(
                order.items.map(i => i.name + " × " + i.quantity).join(", ")
              )}</p>
            </article>
          `;
        }).join("");

  } catch (e) {
    el("myOrders").textContent = e.message;
  }
}

loadProducts();
