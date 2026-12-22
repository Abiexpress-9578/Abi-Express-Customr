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

/* =========================================
   APP LANGUAGE TRANSLATIONS
========================================= */

const ABI_TRANSLATIONS = {
  ml: {
    "Shop by Category": "വിഭാഗങ്ങൾ അനുസരിച്ച് വാങ്ങുക",
    "🛍️ Shop by Category": "🛍️ വിഭാഗങ്ങൾ അനുസരിച്ച് വാങ്ങുക",
    "Special Offers": "പ്രത്യേക ഓഫറുകൾ",
    "🎉 Special Offers": "🎉 പ്രത്യേക ഓഫറുകൾ",
    "Fresh Products": "പുതിയ ഉൽപ്പന്നങ്ങൾ",
    "🌟 Fresh Products": "🌟 പുതിയ ഉൽപ്പന്നങ്ങൾ",
    "My Shopping Cart": "എന്റെ ഷോപ്പിംഗ് കാർട്ട്",
    "Customer Account": "ഉപഭോക്തൃ അക്കൗണ്ട്",
    "Sign in or create your account to order.": "ഓർഡർ ചെയ്യാൻ ലോഗിൻ ചെയ്യുക അല്ലെങ്കിൽ അക്കൗണ്ട് സൃഷ്ടിക്കുക.",
    "Login with Mobile Number": "മൊബൈൽ നമ്പർ ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക",
    "Enter your mobile number to receive a 6-digit OTP.": "6 അക്ക OTP ലഭിക്കാൻ മൊബൈൽ നമ്പർ നൽകുക.",
    "Send OTP": "OTP അയയ്ക്കുക",
    "Verify OTP & Login": "OTP പരിശോധിച്ച് ലോഗിൻ ചെയ്യുക",
    "OR LOGIN WITH EMAIL": "അല്ലെങ്കിൽ ഇമെയിൽ ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക",
    "Sign Up": "രജിസ്റ്റർ ചെയ്യുക",
    "Login": "ലോഗിൻ",
    "Sign Out": "ലോഗ്ഔട്ട്",
    "Please sign in.": "ദയവായി ലോഗിൻ ചെയ്യുക.",
    "Delivery Details": "ഡെലിവറി വിവരങ്ങൾ",
    "Payment Method": "പണമടയ്ക്കുന്ന രീതി",
    "Cash on Delivery": "സാധനം ലഭിക്കുമ്പോൾ പണം നൽകുക",
    "Place My Order": "എന്റെ ഓർഡർ നൽകുക",
    "My Orders": "എന്റെ ഓർഡറുകൾ",
    "Thank You for Choosing ABI Express!": "ABI Express തിരഞ്ഞെടുക്കുന്നതിന് നന്ദി!",
    "Fresh Products • Easy Ordering • Home Delivery": "പുതിയ ഉൽപ്പന്നങ്ങൾ • എളുപ്പത്തിലുള്ള ഓർഡർ • വീട്ടിലെത്തിച്ച് നൽകുന്നു",
    "Welcome to ABI Express Fresh Delivery!": "ABI Express Fresh Delivery-യിലേക്ക് സ്വാഗതം!",
    "FRESH PRODUCTS": "പുതിയ ഉൽപ്പന്നങ്ങൾ",
    "FAST DELIVERY": "വേഗത്തിലുള്ള ഡെലിവറി",
    "BEST QUALITY": "മികച്ച ഗുണമേന്മ",
    "CUSTOMER CARE": "ഉപഭോക്തൃ സഹായം",
    "Search products...": "ഉൽപ്പന്നങ്ങൾ തിരയുക...",
    "Search": "തിരയുക",
    "All": "എല്ലാം",
    "Add to Cart": "കാർട്ടിൽ ചേർക്കുക",
    "In Stock": "സ്റ്റോക്കുണ്ട്",
    "Out of Stock": "സ്റ്റോക്കില്ല",
    "Your cart is empty.": "നിങ്ങളുടെ കാർട്ട് ശൂന്യമാണ്.",
    "Cart is empty.": "കാർട്ട് ശൂന്യമാണ്.",
    "Total": "ആകെ",
    "Total:": "ആകെ:",
    "Remove": "നീക്കം ചെയ്യുക",
    "Loading products...": "ഉൽപ്പന്നങ്ങൾ ലോഡ് ചെയ്യുന്നു...",
    "Loading categories...": "വിഭാഗങ്ങൾ ലോഡ് ചെയ്യുന്നു...",
    "Loading offers...": "ഓഫറുകൾ ലോഡ് ചെയ്യുന്നു...",
    "Product Not Available": "ഉൽപ്പന്നം ലഭ്യമല്ല",
    "Your full name": "നിങ്ങളുടെ മുഴുവൻ പേര്",
    "Mobile number": "മൊബൈൽ നമ്പർ",
    "Full delivery address": "പൂർണ്ണമായ ഡെലിവറി വിലാസം",
    "PIN code": "പിൻകോഡ്",
    "Email address (optional)": "ഇമെയിൽ വിലാസം (നിർബന്ധമില്ല)",
    "Password": "പാസ്‌വേഡ്",
    "Enter 6-digit OTP": "6 അക്ക OTP നൽകുക",
    "Order": "ഓർഡർ",
    "Order:": "ഓർഡർ:",
    "Status:": "നിലവാരം:",
    "Payment:": "പണമടയ്ക്കൽ:",
    "Address:": "വിലാസം:",
    "Items:": "ഉൽപ്പന്നങ്ങൾ:",
    "Refresh My Orders": "എന്റെ ഓർഡറുകൾ പുതുക്കുക",
    "Refresh Orders": "ഓർഡറുകൾ പുതുക്കുക",
    "Your Delivery Code": "നിങ്ങളുടെ ഡെലിവറി കോഡ്",
    "Expires:": "കാലാവധി:",
    "Free Delivery": "സൗജന്യ ഡെലിവറി",
    "Available stock മാത്രം ചേർക്കാം.": "ലഭ്യമായ സ്റ്റോക്ക് മാത്രമേ ചേർക്കാനാകൂ.",
    "ഈ Browser-ൽ Voice Search ലഭ്യമല്ല.": "ഈ ബ്രൗസറിൽ ശബ്ദത്തിലൂടെ തിരയാൻ കഴിയില്ല.",
    "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക.": "തിരയാനുള്ള വാക്കുകൾ ലഭിച്ചു. പരിശോധിച്ച് തിരയുക അമർത്തുക.",
    "Voice Search പ്രവർത്തിച്ചില്ല.": "ശബ്ദ തിരയൽ പ്രവർത്തിച്ചില്ല.",
    "Phone number നൽകുക.": "മൊബൈൽ നമ്പർ നൽകുക.",
    "OTP അയച്ചു. OTP നൽകുക.": "OTP അയച്ചിട്ടുണ്ട്. OTP നൽകുക.",
    "Phone Login വിജയിച്ചു.": "മൊബൈൽ ലോഗിൻ വിജയിച്ചു.",
    "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.": "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.",
    "Account സൃഷ്ടിച്ചു.": "അക്കൗണ്ട് സൃഷ്ടിച്ചു.",
    "Login വിജയിച്ചു.": "ലോഗിൻ വിജയിച്ചു.",
    "Logout ചെയ്തു.": "ലോഗ്ഔട്ട് ചെയ്തു.",
    "ആദ്യം Login ചെയ്യുക.": "ആദ്യം ലോഗിൻ ചെയ്യുക.",
    "Cart ശൂന്യമാണ്.": "കാർട്ട് ശൂന്യമാണ്.",
    "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.": "പേര്, ഫോൺ നമ്പർ, വിലാസം, പിൻകോഡ് എന്നിവ നൽകുക.",
    "ഈ PIN Code-ൽ ഇപ്പോൾ Delivery ലഭ്യമല്ല.": "ഈ പിൻകോഡിൽ ഇപ്പോൾ ഡെലിവറി ലഭ്യമല്ല.",
    "UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക.": "UPI പണമടയ്ക്കൽ ഇപ്പോഴും സജ്ജമാക്കിയിട്ടില്ല. പണം ലഭിക്കുമ്പോൾ നൽകുക എന്നത് തിരഞ്ഞെടുക്കുക.",
    "Order വിജയകരമായി നൽകി. Order ID:": "ഓർഡർ വിജയകരമായി നൽകി. ഓർഡർ നമ്പർ:",
    "ഇതുവരെ Orders ഒന്നുമില്ല.": "ഇതുവരെ ഓർഡറുകളൊന്നുമില്ല.",
    "Orders പരിശോധിക്കുന്നു...": "ഓർഡറുകൾ പരിശോധിക്കുന്നു...",
    "Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.": "ലോഗിൻ ചെയ്താൽ നിങ്ങളുടെ ഓർഡറുകൾ കാണാം.",
    "Orders ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല:": "ഓർഡറുകൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല:",
    "Delivery Code ഇപ്പോൾ ലഭ്യമല്ല.": "ഡെലിവറി കോഡ് ഇപ്പോൾ ലഭ്യമല്ല.",
    "ഈ 4 അക്ക Code Delivery Partner-നോട് പറയുക.": "ഈ 4 അക്ക കോഡ് ഡെലിവറി പങ്കാളിയോട് പറയുക.",
    "Code മറ്റാരുമായും പങ്കിടരുത്.": "ഈ കോഡ് മറ്റാരുമായും പങ്കിടരുത്.",
    "Placed": "ഓർഡർ ലഭിച്ചു",
    "Confirmed": "ഓർഡർ സ്ഥിരീകരിച്ചു",
    "Preparing": "തയ്യാറാക്കുന്നു",
    "Out for delivery": "ഡെലിവറിക്ക് പുറപ്പെട്ടു",
    "Delivered": "വിതരണം ചെയ്തു",
    "Cancelled": "റദ്ദാക്കി",
    "pending_collection": "പണം ലഭിക്കാനുണ്ട്",
    "paid": "പണം ലഭിച്ചു",
    "pending": "കാത്തിരിക്കുന്നു",
    "COD": "സാധനം ലഭിക്കുമ്പോൾ പണം നൽകുക",
    "UPI": "UPI"
  },

  ta: {
    "Shop by Category": "வகைகளின்படி வாங்குங்கள்",
    "🛍️ Shop by Category": "🛍️ வகைகளின்படி வாங்குங்கள்",
    "Special Offers": "சிறப்பு சலுகைகள்",
    "🎉 Special Offers": "🎉 சிறப்பு சலுகைகள்",
    "Fresh Products": "புதிய பொருட்கள்",
    "🌟 Fresh Products": "🌟 புதிய பொருட்கள்",
    "My Shopping Cart": "எனது வாங்கும் கூடை",
    "Customer Account": "வாடிக்கையாளர் கணக்கு",
    "Sign in or create your account to order.": "ஆர்டர் செய்ய உள்நுழையவும் அல்லது கணக்கை உருவாக்கவும்.",
    "Login with Mobile Number": "மொபைல் எண்ணைப் பயன்படுத்தி உள்நுழையவும்",
    "Enter your mobile number to receive a 6-digit OTP.": "6 இலக்க OTP பெற உங்கள் மொபைல் எண்ணை உள்ளிடவும்.",
    "Send OTP": "OTP அனுப்பவும்",
    "Verify OTP & Login": "OTP சரிபார்த்து உள்நுழையவும்",
    "OR LOGIN WITH EMAIL": "அல்லது மின்னஞ்சல் மூலம் உள்நுழையவும்",
    "Sign Up": "பதிவு செய்யவும்",
    "Login": "உள்நுழைவு",
    "Sign Out": "வெளியேறு",
    "Please sign in.": "தயவுசெய்து உள்நுழையவும்.",
    "Delivery Details": "விநியோக விவரங்கள்",
    "Payment Method": "பணம் செலுத்தும் முறை",
    "Cash on Delivery": "பொருள் கிடைக்கும்போது பணம் செலுத்தவும்",
    "Place My Order": "எனது ஆர்டரை பதிவு செய்யவும்",
    "My Orders": "எனது ஆர்டர்கள்",
    "Thank You for Choosing ABI Express!": "ABI Express-ஐ தேர்ந்தெடுத்ததற்கு நன்றி!",
    "Fresh Products • Easy Ordering • Home Delivery": "புதிய பொருட்கள் • எளிய ஆர்டர் • வீட்டு விநியோகம்",
    "Welcome to ABI Express Fresh Delivery!": "ABI Express Fresh Delivery-க்கு வரவேற்கிறோம்!",
    "FRESH PRODUCTS": "புதிய பொருட்கள்",
    "FAST DELIVERY": "விரைவான விநியோகம்",
    "BEST QUALITY": "சிறந்த தரம்",
    "CUSTOMER CARE": "வாடிக்கையாளர் சேவை",
    "Search products...": "பொருட்களைத் தேடுங்கள்...",
    "Search": "தேடுங்கள்",
    "All": "அனைத்தும்",
    "Add to Cart": "கூடையில் சேர்க்கவும்",
    "In Stock": "இருப்பில் உள்ளது",
    "Out of Stock": "இருப்பில் இல்லை",
    "Your cart is empty.": "உங்கள் கூடை காலியாக உள்ளது.",
    "Cart is empty.": "கூடை காலியாக உள்ளது.",
    "Total": "மொத்தம்",
    "Total:": "மொத்தம்:",
    "Remove": "நீக்கவும்",
    "Loading products...": "பொருட்கள் ஏற்றப்படுகின்றன...",
    "Loading categories...": "வகைகள் ஏற்றப்படுகின்றன...",
    "Loading offers...": "சலுகைகள் ஏற்றப்படுகின்றன...",
    "Product Not Available": "பொருள் கிடைக்கவில்லை",
    "Your full name": "உங்கள் முழுப் பெயர்",
    "Mobile number": "மொபைல் எண்",
    "Full delivery address": "முழு விநியோக முகவரி",
    "PIN code": "அஞ்சல் குறியீடு",
    "Email address (optional)": "மின்னஞ்சல் முகவரி (விருப்பமானது)",
    "Password": "கடவுச்சொல்",
    "Enter 6-digit OTP": "6 இலக்க OTP உள்ளிடவும்",
    "Order": "ஆர்டர்",
    "Order:": "ஆர்டர்:",
    "Status:": "நிலை:",
    "Payment:": "பணம் செலுத்துதல்:",
    "Address:": "முகவரி:",
    "Items:": "பொருட்கள்:",
    "Refresh My Orders": "எனது ஆர்டர்களைப் புதுப்பிக்கவும்",
    "Refresh Orders": "ஆர்டர்களைப் புதுப்பிக்கவும்",
    "Your Delivery Code": "உங்கள் விநியோகக் குறியீடு",
    "Expires:": "காலாவதி:",
    "Free Delivery": "இலவச விநியோகம்",
    "Available stock മാത്രം ചേർക്കാം.": "இருக்கும் கையிருப்பை மட்டுமே சேர்க்கலாம்.",
    "ഈ Browser-ൽ Voice Search ലഭ്യമല്ല.": "இந்த உலாவியில் குரல் தேடல் கிடைக்கவில்லை.",
    "വാക്കുകൾ Search ബോക്സിൽ ലഭിച്ചു. പരിശോധിച്ച് Search അമർത്തുക.": "தேடல் சொற்கள் கிடைத்துள்ளன. சரிபார்த்து தேடவும்.",
    "Voice Search പ്രവർത്തിച്ചില്ല.": "குரல் தேடல் செயல்படவில்லை.",
    "Phone number നൽകുക.": "மொபைல் எண்ணை உள்ளிடவும்.",
    "OTP അയച്ചു. OTP നൽകുക.": "OTP அனுப்பப்பட்டது. OTP உள்ளிடவும்.",
    "Phone Login വിജയിച്ചു.": "மொபைல் உள்நுழைவு வெற்றியடைந்தது.",
    "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.": "OTP தவறானது. மீண்டும் சரிபார்க்கவும்.",
    "Account സൃഷ്ടിച്ചു.": "கணக்கு உருவாக்கப்பட்டது.",
    "Login വിജയിച്ചു.": "உள்நுழைவு வெற்றியடைந்தது.",
    "Logout ചെയ്തു.": "வெளியேறிவிட்டீர்கள்.",
    "ആദ്യം Login ചെയ്യുക.": "முதலில் உள்நுழையவும்.",
    "Cart ശൂന്യമാണ്.": "கூடை காலியாக உள்ளது.",
    "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.": "பெயர், மொபைல் எண், முகவரி, அஞ்சல் குறியீடு ஆகியவற்றை உள்ளிடவும்.",
    "ഈ PIN Code-ൽ ഇപ്പോൾ Delivery ലഭ്യമല്ല.": "இந்த அஞ்சல் குறியீட்டில் தற்போது விநியோகம் இல்லை.",
    "UPI Merchant Payment ഇപ്പോഴും configure ചെയ്തിട്ടില്ല. COD തിരഞ്ഞെടുക്കുക.": "UPI கட்டணம் இன்னும் அமைக்கப்படவில்லை. பொருள் கிடைக்கும்போது பணம் செலுத்துவதைத் தேர்ந்தெடுக்கவும்.",
    "Order വിജയകരമായി നൽകി. Order ID:": "ஆர்டர் வெற்றிகரமாக பதிவு செய்யப்பட்டது. ஆர்டர் எண்:",
    "ഇതുവരെ Orders ഒന്നുമില്ല.": "இதுவரை ஆர்டர்கள் எதுவும் இல்லை.",
    "Orders പരിശോധിക്കുന്നു...": "ஆர்டர்கள் சரிபார்க்கப்படுகின்றன...",
    "Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.": "உள்நுழைந்தால் உங்கள் ஆர்டர்களைக் காணலாம்.",
    "Orders ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല:": "ஆர்டர்களைப் பெற முடியவில்லை:",
    "Delivery Code ഇപ്പോൾ ലഭ്യമല്ല.": "விநியோகக் குறியீடு இப்போது கிடைக்கவில்லை.",
    "ഈ 4 അക്ക Code Delivery Partner-നോട് പറയുക.": "இந்த 4 இலக்க குறியீட்டை விநியோகப் பணியாளரிடம் தெரிவிக்கவும்.",
    "Code മറ്റാരുമായും പങ്കിടരുത്.": "இந்தக் குறியீட்டை வேறு யாருடனும் பகிர வேண்டாம்.",
    "Placed": "ஆர்டர் பெறப்பட்டது",
    "Confirmed": "ஆர்டர் உறுதி செய்யப்பட்டது",
    "Preparing": "தயாராகிறது",
    "Out for delivery": "விநியோகத்திற்கு புறப்பட்டது",
    "Delivered": "வழங்கப்பட்டது",
    "Cancelled": "ரத்து செய்யப்பட்டது",
    "pending_collection": "பணம் பெறப்பட வேண்டும்",
    "paid": "பணம் செலுத்தப்பட்டது",
    "pending": "நிலுவையில் உள்ளது",
    "COD": "பொருள் கிடைக்கும்போது பணம் செலுத்தவும்",
    "UPI": "UPI"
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

  const dictionary = ABI_TRANSLATIONS[language()];
  return dictionary[text] || text;
}

function setLanguage(lang) {
  if (!["en", "ml", "ta"].includes(lang)) return;

  localStorage.setItem("abiLanguage", lang);

  renderCategories();
  renderProducts();
  renderCart();

  window.applyAbiAppLanguage?.(lang);

  if (currentUser) {
    loadMyOrders();
  }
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

/* =========================================
   MULTILINGUAL PRODUCT NAMES
========================================= */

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
   PRODUCTS
========================================= */

async function loadProducts() {
  const area = $("products");
  if (area) area.textContent = t("Loading products...");

  try {
    const snap = await getDocs(collection(db, "products"));

    productsList = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    })).filter(p => p.active !== false);

    renderProducts();
  } catch (error) {
    console.error(error);
    if (area) area.textContent = t("ഉൽപ്പന്നങ്ങൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല.");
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
    const searchMatch = !searchText || searchable.includes(searchText);

    return categoryMatch && searchMatch;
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
          <span>
            ${safe(productName(item))} × ${item.quantity}
          </span>

          <strong>${money(item.price * item.quantity)}</strong>

          <button type="button" data-minus="${safe(item.id)}">−</button>
          <button type="button" data-plus="${safe(item.id)}">+</button>
          <button type="button" data-remove="${safe(item.id)}">${safe(t("Remove"))}</button>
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
    total.textContent = t("Total:") + " " + money(getTotal());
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
    alert(t("Available stock മാത്രം ചേർക്കാം."));
  }

  renderCart();
}
/* =========================================
   CATEGORIES
========================================= */

async function loadCategories() {
  const area = $("categories");
  if (area) area.textContent = t("Loading categories...");

  try {
    const snap = await getDocs(collection(db, "categories"));

    categoriesList = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    renderCategories();
  } catch (error) {
    console.error(error);
    if (area) area.textContent = t("വിഭാഗങ്ങൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല.");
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
   Separate from App Language
========================================= */

function startVoiceSearch(lang = "en-IN") {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert(t("ഈ Browser-ൽ Voice Search ലഭ്യമല്ല."));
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

  recognition.onerror = error => {
    console.error("Voice search error:", error);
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

  const formattedPhone = phone.startsWith("+")
    ? phone
    : "+91" + digits;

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

    if ($("otpSection")) {
      $("otpSection").hidden = false;
    }

    message("phoneAuthMsg", "OTP അയച്ചു. OTP നൽകുക.");

  } catch (error) {
    console.error(error);

    message(
      "phoneAuthMsg",
      "OTP അയക്കാൻ കഴിഞ്ഞില്ല: " + error.message,
      true
    );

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

    message(
      "phoneAuthMsg",
      "OTP തെറ്റാണ്. വീണ്ടും പരിശോധിക്കുക.",
      true
    );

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
    await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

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
    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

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

  return date.toLocaleString(
    language() === "ml" ? "ml-IN" :
    language() === "ta" ? "ta-IN" : "en-IN",
    {
      dateStyle: "medium",
      timeStyle: "short"
    }
  );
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

    if (area) {
      area.textContent = t("Login ചെയ്താൽ നിങ്ങളുടെ Orders കാണാം.");
    }
  }
});

/* =========================================
   CHECKOUT - SERVICE PIN VALIDATION
========================================= */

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
    message(
      "orderMsg",
      "പേര്, ഫോൺ, വിലാസം, PIN Code എന്നിവ നൽകുക.",
      true
    );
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
    if (button) {
      button.disabled = !currentUser;
    }
  }
});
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
                ${safe(t("ഈ 4 അക്ക Code Delivery Partner-നോട് പറയുക."))}
              </p>

              <p style="margin:5px 0;font-size:12px;color:#52647d;">
                ${safe(t("Expires:"))} ${safe(expiry)}
              </p>

              <p style="margin:5px 0;font-size:12px;color:#52647d;">
                ${safe(t("Code മറ്റാരുമായും പങ്കിടരുത്."))}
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
              <strong>${safe(t("Delivery Code ഇപ്പോൾ ലഭ്യമല്ല."))}</strong>

              <p style="margin:5px 0;">
                ${safe(error.message)}
              </p>

              <button type="button" data-refresh-orders>
                ${safe(t("Refresh Orders"))}
              </button>
            </div>
          `;
        }
      }

      const orderItemsHtml = (order.items || []).map(item => `
        ${safe(productName(item))} × ${Number(item.quantity || 0)}
      `).join(", ");

      const statusText = t(order.status || "placed");
      const paymentText = t(order.payment || "COD");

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

          <h3>${safe(t("Order:"))} ${safe(d.id)}</h3>

          <p>${safe(t("Status:"))}
            <strong>${safe(statusText)}</strong>
          </p>

          <p>${safe(t("Payment:"))} ${safe(paymentText)}</p>

          <p>${safe(t("Total:"))} ${money(order.total)}</p>

          <p>${safe(t("Address:"))} ${safe(order.address || "")}</p>

          <p>${safe(t("Items:"))} ${orderItemsHtml}</p>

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
        ${safe(t("Refresh My Orders"))}
      </button>
    `;

    area.querySelectorAll("[data-refresh-orders]").forEach(button => {
      button.addEventListener("click", () => loadMyOrders());
    });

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
   SAFE STATIC PAGE TRANSLATION
   No MutationObserver
   No repeated dynamic DOM translation
========================================= */

(function setupAbiAppTranslations() {
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();

  /*
    These areas create their own translated content.
    Do not scan them in the static page translator.
  */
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
      if (node.nodeValue !== original) {
        node.nodeValue = original;
      }
      return;
    }

    const dictionary = ABI_TRANSLATIONS[lang];
    if (!dictionary) return;

    const trimmed = original.trim();
    if (!trimmed) return;

    const translated = dictionary[trimmed];

    if (translated) {
      const next = original.replace(trimmed, translated);

      if (node.nodeValue !== next) {
        node.nodeValue = next;
      }
    } else if (node.nodeValue !== original) {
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

    const attributes = [
      ["placeholder", original.placeholder],
      ["aria-label", original.ariaLabel],
      ["title", original.title]
    ];

    attributes.forEach(([attributeName, originalValue]) => {
      if (originalValue === null || originalValue === undefined) {
        return;
      }

      const translated = lang === "en"
        ? originalValue
        : (dictionary[originalValue] || originalValue);

      if (element.getAttribute(attributeName) !== translated) {
        element.setAttribute(attributeName, translated);
      }
    });
  }

  function translateStaticPage(lang) {
    const root = document.body;
    if (!root) return;

    /*
      Scan only static text.
      Dynamic product/cart/order areas are skipped.
    */
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;

          if (!parent) {
            return NodeFilter.FILTER_REJECT;
          }

          if (
            parent.tagName === "SCRIPT" ||
            parent.tagName === "STYLE" ||
            parent.tagName === "NOSCRIPT"
          ) {
            return NodeFilter.FILTER_REJECT;
          }

          if (isInsideDynamicArea(parent)) {
            return NodeFilter.FILTER_REJECT;
          }

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    let node;

    while ((node = walker.nextNode())) {
      translateTextNode(node, lang);
    }

    /*
      Translate static input placeholders and button attributes.
      Dynamic areas are excluded.
    */
    root.querySelectorAll("input, textarea, button").forEach(element => {
      translateElementAttributes(element, lang);
    });

    const selector = $("appLanguage");

    if (selector && selector.value !== lang) {
      selector.value = lang;
    }

    document.documentElement.lang = lang;
  }

  window.applyAbiAppLanguage = function(lang) {
    const selected = ["en", "ml", "ta"].includes(lang)
      ? lang
      : "en";

    translateStaticPage(selected);
  };

  /*
    Do not add another language change listener here.
    The HTML onchange can call window.setLanguage().
  */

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
