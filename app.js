const CATS = [
  "Women Clothing",
  "Men Clothing",
  "Women Footwear",
  "Men Footwear",
  "Wigs",
  "Bags",
  "Jewelry",
  "Cosmetics",
  "Aesthetics",
  "Watches",
  "Glasses"
];

const SEED = [
  {
    id: 101,
    name: "Bone Straight Signature Wig",
    category: "Wigs",
    price: 95000,
    image: "https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?auto=format&fit=crop&w=850&q=85",
    images: [],
    description: "A sleek, polished finish.",
    active: true,
    discount: false,
    discountPercent: 0,
    bestseller: true,
    newarrival: false,
    variants: [],
    minDeposit: 25000,
    maxDeposit: 60000,
    periodUnit: "weeks",
    minPeriods: 2,
    maxPeriods: 6
  },
  {
    id: 102,
    name: "Silk Straight Luxury Unit",
    category: "Wigs",
    price: 112000,
    image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=850&q=85",
    images: [],
    description: "Smooth movement and a refined finish.",
    active: true,
    discount: true,
    discountPercent: 10,
    bestseller: false,
    newarrival: true,
    variants: [],
    minDeposit: 25000,
    maxDeposit: 70000,
    periodUnit: "both",
    minPeriods: 2,
    maxPeriods: 8
  },
  {
    id: 103,
    name: "Pixie Curl Wig",
    category: "Wigs",
    price: 78000,
    image: "https://images.unsplash.com/photo-1580618672591-eb180b1a973f?auto=format&fit=crop&w=850&q=85",
    images: [],
    description: "Defined curls with a soft silhouette.",
    active: true,
    discount: false,
    discountPercent: 0,
    bestseller: true,
    newarrival: false,
    variants: [],
    minDeposit: 20000,
    maxDeposit: 50000,
    periodUnit: "weeks",
    minPeriods: 2,
    maxPeriods: 6
  }
];

const read = (k, d) => {
  try {
    const current = localStorage.getItem("kemolux_" + k);
    return JSON.parse(current) ?? d;
  } catch {
    return d;
  }
};

let products = [];

let cart = read("cart", []).map(item => ({...item, lineId:item.lineId || `line-${crypto.randomUUID()}`}));
let wishlist = read("wishlist", []);
let orders = [];
let customers = [];
let bank = { bankName:"", accountNumber:"", accountName:"", whatsapp:"", instagram:"", formspreeEndpoint:"" };

const $ = s => document.querySelector(s);
const money = n => "₦" + Number(n || 0).toLocaleString("en-NG");

let toastTimer;

const IMAGE_DB_NAME = "kemolux-product-media";
const IMAGE_DB_STORE = "images";
let imageDbPromise;
function openImageDB() {
  if (!window.indexedDB) return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  if (!imageDbPromise) imageDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(IMAGE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const mediaDb = request.result;
      if (!mediaDb.objectStoreNames.contains(IMAGE_DB_STORE)) mediaDb.createObjectStore(IMAGE_DB_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return imageDbPromise;
}
async function putProductImage(key, dataUrl) {
  const mediaDb = await openImageDB();
  return new Promise((resolve, reject) => {
    const tx = mediaDb.transaction(IMAGE_DB_STORE, "readwrite");
    tx.objectStore(IMAGE_DB_STORE).put({ key, dataUrl });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function getProductImage(key) {
  const mediaDb = await openImageDB();
  return new Promise((resolve, reject) => {
    const req = mediaDb.transaction(IMAGE_DB_STORE, "readonly").objectStore(IMAGE_DB_STORE).get(key);
    req.onsuccess = () => resolve(req.result?.dataUrl || null);
    req.onerror = () => reject(req.error);
  });
}
function mediaKey(productId, index) { return `product-${productId}-image-${index}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`; }
function isInlineImage(value) { return typeof value === "string" && value.startsWith("data:image/"); }
function compactProduct(product) {
  const copy = { ...product };
  const imgs = Array.isArray(copy.images) && copy.images.length ? copy.images : (copy.image ? [copy.image] : []);
  copy.images = imgs.map((src, i) => copy.imageKeys?.[i] ? `idb:${copy.imageKeys[i]}` : (isInlineImage(src) || (typeof src === "string" && src.startsWith("blob:")) ? "" : src)).filter(Boolean);
  if (copy.imageKeys?.[0]) copy.image = `idb:${copy.imageKeys[0]}`;
  else if (isInlineImage(copy.image) || (typeof copy.image === "string" && copy.image.startsWith("blob:"))) copy.image = "";
  return copy;
}
function compactShoppingItem(item) {
  const copy = { ...item, images: [] };
  if (isInlineImage(copy.image) || (typeof copy.image === "string" && copy.image.startsWith("blob:"))) copy.image = "";
  return copy;
}
function persist() {
  // Cart and wishlist are intentionally device-specific. Shared store data is stored only in Supabase.
  let ok = true;
  for (const [key, value] of [["kemolux_cart", cart.map(compactShoppingItem)], ["kemolux_wishlist", wishlist.map(compactShoppingItem)]]) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (err) { ok = false; console.error(`Could not save ${key}:`, err); }
  }
  counts();
  if (!ok) toast("Your bag or wishlist could not be saved on this device.");
  return ok;
}
function productToRow(p) {
  return { id:p.id, title:p.name, category:p.category, price:Number(p.price||0),
    image_urls:(p.images||(p.image?[p.image]:[])).filter(Boolean), description:p.description||"",
    is_active:!!p.active, is_archived:!!p.archived, show_discounted:!!p.discount,
    discount_percent:Number(p.discountPercent||0), show_bestseller:!!p.bestseller,
    show_new_arrival:!!p.newarrival, varieties:p.variants||[],
    installment_min_deposit:Number(p.minDeposit||0), installment_max_deposit:Number(p.maxDeposit||0),
    period_unit:p.periodUnit||"weeks", min_periods:Number(p.minPeriods||1), max_periods:Number(p.maxPeriods||6) };
}
async function saveProductToCloud(p) {
  const client=window.kemoluxSupabase;
  if(!client) throw new Error("Supabase is not configured.");
  const {error}=await client.from("kemolux_products").upsert(productToRow(p),{onConflict:"id"});
  if(error) throw error;
}
async function uploadProductImage(dataUrl, productId, index) {
  const client=window.kemoluxSupabase;
  if(!client) throw new Error("Supabase is not configured.");
  const blob=await (await fetch(dataUrl)).blob();
  const ext=blob.type.includes("png")?"png":"jpg";
  const path=`${productId}/${Date.now()}-${index}.${ext}`;
  const {error}=await client.storage.from("product-images").upload(path,blob,{contentType:blob.type||"image/jpeg",upsert:true});
  if(error) throw error;
  return client.storage.from("product-images").getPublicUrl(path).data.publicUrl;
}
async function loadStoreSettings() {
  const client=window.kemoluxSupabase;
  if(!client) throw new Error("Supabase is not configured.");
  // This project uses the existing key/value JSONB settings table.
  const {data,error}=await client.from("kemolux_store_settings").select("setting_value").eq("setting_key","store").maybeSingle();
  if(error) throw error;
  const value=data?.setting_value && typeof data.setting_value === "object" ? data.setting_value : {};
  bank={bankName:value.bank_name||"",accountNumber:value.account_number||"",accountName:value.account_name||"",whatsapp:value.whatsapp||"",instagram:value.instagram||"",formspreeEndpoint:value.formspree_endpoint||""};
  setupCheckout();
  document.querySelectorAll("[data-whatsapp]").forEach(e=>e.href=bank.whatsapp||"https://wa.me/2340000000000");
  document.querySelectorAll("[data-instagram]").forEach(e=>e.href=bank.instagram||"https://instagram.com/");
  renderSharedFooter();
}

async function hydrateProductImages() {
  let migrated = false;
  for (const product of products) {
    const stored = Array.isArray(product.images) && product.images.length ? product.images : (product.image ? [product.image] : []);
    product.imageKeys = Array.isArray(product.imageKeys) ? product.imageKeys : [];
    const hydrated = [];
    for (let i = 0; i < stored.length; i++) {
      const src = stored[i];
      if (typeof src === "string" && src.startsWith("idb:")) {
        const key = src.slice(4);
        product.imageKeys[i] = key;
        try {
          const dataUrl = await getProductImage(key);
          hydrated.push(dataUrl ? URL.createObjectURL(await (await fetch(dataUrl)).blob()) : "");
        } catch (err) { console.warn("Could not restore product image:", err); hydrated.push(""); }
      } else if (isInlineImage(src)) {
        const key = mediaKey(product.id, i);
        try {
          await putProductImage(key, src);
          product.imageKeys[i] = key;
          hydrated.push(URL.createObjectURL(await (await fetch(src)).blob()));
          migrated = true;
        } catch (err) { console.warn("Could not migrate product image:", err); hydrated.push(src); }
      } else {
        hydrated.push(src || "");
      }
    }
    product.images = hydrated.filter(Boolean);
    if (product.images.length) product.image = product.images[0];
  }
  if (migrated) persist();
  renderHome(); renderCollection(); renderWishlist(); renderCart(); renderAdmin();
}

async function loadProductsFromSupabase() {
  const client = window.kemoluxSupabase;

  if (!client) {
    products = [];
    renderHome(); renderCollection(); renderWishlist(); renderCart(); renderAdmin();
    toast("Connect Supabase to load the shared catalogue.");
    return;
  }

  try {
    const { data, error } = await client
      .from("kemolux_products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!Array.isArray(data)) {
      throw new Error("Supabase returned an invalid product list.");
    }

    products = data.map(row => {
      const images = Array.isArray(row.image_urls)
        ? row.image_urls.filter(Boolean)
        : [];

      return {
        id: row.id,
        name: row.title,
        category: CATS.includes(row.category) ? row.category : "Wigs",
        price: Number(row.price || 0),
        image: images[0] || "",
        images,
        imageKeys: [],
        description: row.description || "",
        active: row.is_active === true,
        archived: row.is_archived === true,
        discount: row.show_discounted === true,
        discountPercent: Number(row.discount_percent || 0),
        bestseller: row.show_bestseller === true,
        newarrival: row.show_new_arrival === true,
        variants: Array.isArray(row.varieties) ? row.varieties : [],
        minDeposit: Number(row.installment_min_deposit || 0),
        maxDeposit: Number(row.installment_max_deposit || 0),
        periodUnit: row.period_unit || "weeks",
        minPeriods: Number(row.min_periods || 1),
        maxPeriods: Number(row.max_periods || 6)
      };
    });

    // Refresh every section that uses the product catalogue.
    renderHome();
    renderCollection();
    renderWishlist();
    renderCart();
    renderAdmin();

    console.info(
      "KÉMOLUX products loaded from Supabase:",
      products.length
    );

  } catch (error) {
    console.error("Could not load Supabase products:", error);
    toast("Products could not be loaded. Please refresh the page.");
  }
}

function toast(s) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = s;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function counts() {
  document.querySelectorAll("[data-cart-count]").forEach(e => {
    e.textContent = cart.reduce((n, p) => n + p.qty, 0);
  });
  document.querySelectorAll("[data-wishlist-count]").forEach(e => {
    e.textContent = wishlist.length;
  });
}

function cartLineId(productId, variants = []) {
  return `${productId}::${JSON.stringify((variants || []).map(v => [v.name || "", v.value || ""]).sort((a,b) => a[0].localeCompare(b[0])))}`;
}
function effectivePrice(p) {
  return Math.round(Number(p.price) * (1 - (Number(p.discountPercent || 0) / 100)));
}

function card(p, label = "") {
  let price = effectivePrice(p);
  let image = (p.images && p.images[0]) || p.image || "";

  return `
    <article class="product-card" data-open-product="${p.id}">
      <div class="product-image">
        <img src="${image}" alt="${p.name}" loading="lazy">
        ${label ? `<span class="product-label">${label}</span>` : ""}
      </div>
      <div class="product-info">
        <span class="product-category">${p.category}</span>
        <h3>${p.name}</h3>
        <p class="card-description">${(p.description || "").slice(0, 78)}${(p.description || "").length > 78 ? "…" : ""}</p>
        <div class="product-foot">
          <strong class="product-price">${money(price)} ${p.discountPercent ? `<del>${money(p.price)}</del>` : ""}</strong>
          <div class="card-actions">
            <button type="button" class="card-action add" data-add="${p.id}" aria-label="Add to cart">
              <svg viewBox="0 0 24 24"><path d="M2 3h2l2.4 12.2a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 1.9-1.4L22 7H5"/><circle cx="9" cy="21" r="1"/><circle cx="18" cy="21" r="1"/></svg>
            </button>
            <button type="button" class="card-action" data-wish="${p.id}" aria-label="Add to wishlist">
              <svg viewBox="0 0 24 24"><path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 8.8 2.7Z"/></svg>
            </button>
          </div>
        </div>
        <button type="button" class="product-view-link" data-open-product="${p.id}">VIEW DETAILS</button>
      </div>
    </article>
  `;
}

function openProductModal(p) {
  let modal = $("#productModal");
  if (!modal) return;

  let variants = (p.variants || []).filter(v => v.name && v.options?.length);

  modal.innerHTML = `
    <div class="product-modal-backdrop" data-close-product></div>
    <section class="product-modal-panel" role="dialog" aria-modal="true">
      <button class="modal-close" data-close-product>×</button>
      <div class="modal-gallery">
        <img class="modal-product-image" id="modalMainImage" src="${(p.images && p.images[0]) || p.image || ""}" alt="${p.name}">
        ${(p.images || []).length > 1 ? `<div class="modal-image-thumbs">${p.images.map((src, i) => `<button type="button" class="modal-image-thumb${i === 0 ? " active" : ""}" data-gallery-image="${i}" aria-label="Show product photo ${i + 1}"><img src="${src}" alt=""></button>`).join("")}</div>` : ""}
      </div>
      <div class="modal-product-copy">
        <span class="product-category">${p.category}</span>
        <h2>${p.name}</h2>
        <p>${p.description || "A KÉMOLUX favourite, selected for your style."}</p>
        <strong class="product-price">${money(effectivePrice(p))}</strong>
        <div class="modal-variants">
          ${variants.map((v, i) => `
            <div class="variant-choice-group">
              <b>${v.name}</b>
              <div class="variant-choice-grid" data-variant-group="${i}">
                ${v.options.map((o, j) => `
                  <button type="button" class="variant-choice${j === 0 ? " selected" : ""}" data-variant-choice="${i}" data-option="${j}" data-extra="${Number(v.extraPrices?.[j] || 0)}" aria-pressed="${j === 0}">
                    ${o}${Number(v.extraPrices?.[j] || 0) ? `<small>+${money(v.extraPrices[j])}</small>` : ""}
                  </button>
                `).join("")}
              </div>
            </div>
          `).join("")}
        </div>
        <p class="modal-total">Selected price: <b id="modalSelectedPrice">${money(effectivePrice(p))}</b></p>
        <div class="modal-actions">
          <button class="button dark" data-modal-add="${p.id}">ADD TO CART</button>
          <button class="button outline" data-modal-wish="${p.id}">ADD TO WISHLIST</button>
        </div>
      </div>
    </section>
  `;

  modal.hidden = false;
  modal.dataset.product = p.id;
  modal.dataset.variants = JSON.stringify(variants);
  document.body.classList.add("modal-open");
}

function closeProductModal() {
  let m = $("#productModal");
  if (m) {
    m.hidden = true;
    m.innerHTML = "";
  }
  document.body.classList.remove("modal-open");
}

function modalSelection() {
  let m = $("#productModal");
  let p = products.find(x => String(x.id) === m?.dataset.product);
  if (!p) return null;

  let vars = JSON.parse(m.dataset.variants || "[]");

  let selected = vars.map((v, i) => {
    let chosen = m.querySelector(`[data-variant-choice="${i}"].selected`);
    let j = Number(chosen?.dataset.option || 0);
    return {
      name: v.name,
      value: v.options[j],
      extra: Number(v.extraPrices?.[j] || 0)
    };
  });

  return {
    p,
    selected,
    price: Math.round(
      (Number(p.price) + selected.reduce((n, v) => n + v.extra, 0)) *
      (1 - Number(p.discountPercent || 0) / 100)
    )
  };
}

function grid(id, list, label) {
  const el = $("#" + id);
  if (el) el.innerHTML = list.map(p => card(p, label)).join("");
}

function renderHome() {
  let active = products.filter(p => p.active);
  let d = active.filter(p => p.discount || Number(p.discountPercent) > 0);
  let b = active.filter(p => p.bestseller);
  let n = active.filter(p => p.newarrival);

  grid("discountedGrid", d, "DISCOUNTED");
  grid("bestsellerGrid", b, "BEST SELLER");
  grid("newarrivalGrid", n, "NEW ARRIVAL");

  [
    ["discountedEmpty", d],
    ["bestsellerEmpty", b],
    ["newarrivalEmpty", n]
  ].forEach(([id, a]) => {
    let e = $("#" + id);
    if (e) e.hidden = !!a.length;
  });

  let a = $("#textureLinks");
  if (a) {
    const categoryPhotos = {
      "Women Clothing":"https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
      "Men Clothing":"https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=900&q=85",
      "Women Footwear":"https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=900&q=85",
      "Men Footwear":"https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85",
      "Wigs":"https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=900&q=85",
      "Bags":"https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85",
      "Jewelry":"https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=900&q=85",
      "Cosmetics":"https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=900&q=85",
      "Aesthetics":"https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",
      "Watches":"https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85",
      "Glasses":"https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=85"
    };
    a.innerHTML = CATS.map(c =>
      `<a class="category-photo-card" href="collection.html?category=${encodeURIComponent(c)}" style="--category-photo:url('${categoryPhotos[c] || ''}')"><span>${c}</span></a>`
    ).join("");
  }
}

function renderCollection() {
  let host = $("#catalogueGrid");
  if (!host) return;

  let category = new URLSearchParams(location.search).get("category") || "All";
  let tag = new URLSearchParams(location.search).get("tag") || "";
  let search = $("#catalogueSearch")?.value.toLowerCase() || "";
  let sort = $("#sortProducts")?.value || "featured";

  let list = products.filter(p =>
    p.active &&
    (!category || category === "All" || p.category === category) &&
    (!tag ||
      (tag === "discount" && (p.discount || p.discountPercent > 0)) ||
      (tag === "bestseller" && p.bestseller) ||
      (tag === "new" && p.newarrival)
    ) &&
    (`${p.name} ${p.category}`).toLowerCase().includes(search)
  );

  if (sort === "low") list.sort((a, b) => effectivePrice(a) - effectivePrice(b));
  if (sort === "high") list.sort((a, b) => effectivePrice(b) - effectivePrice(a));
  if (sort === "az") list.sort((a, b) => a.name.localeCompare(b.name));

  host.innerHTML = list.map(p =>
    card(p, p.discountPercent ? "DISCOUNT" : p.newarrival ? "NEW" : p.bestseller ? "BEST SELLER" : "")
  ).join("");

  $("#resultCount").textContent = `${list.length} products`;
  $("#catalogueEmpty").hidden = !!list.length;
}

function renderWishlist() {
  let el = $("#wishlistPageGrid");
  if (!el) return;

  let list = wishlist.map(w => products.find(p => String(p.id) === String(w.id)) || w);

  el.innerHTML = list.map(p => {
    let markup = card(p);
    return markup.replace(
      `data-wish="${p.id}" aria-label="Add to wishlist"`,
      `data-remove-wish="${p.id}" aria-label="Remove from wishlist" title="Remove from wishlist"`
    );
  }).join("");

  $("#wishlistEmpty").hidden = !!list.length;
}

function renderCart() {
  let el = $("#cartPageItems");
  if (!el) return;

  if (!cart.length) {
    el.innerHTML = `
      <div class="empty-catalogue">
        <h3>Your bag is empty</h3>
        <p>Discover the KÉMOLUX collection and add a style you love.</p>
        <a class="button dark" href="collection.html">SHOP COLLECTION</a>
      </div>
    `;
    $("#orderSummary").innerHTML = "";
    return;
  }

  el.innerHTML = cart.map(p => {
    const source = products.find(x => String(x.id) === String(p.id)) || p;
    return `
    <div class="cart-line">
      <img src="${(source.images && source.images[0]) || source.image || p.image || ""}" alt="">
      <div>
        <h3>${p.name}</h3>
        <p>${money(effectivePrice(p))}</p>
        <div class="cart-variants">
          ${(p.selectedVariants || []).map(v => `<small>${v.name}: ${v.value}</small>`).join(" · ")}
        </div>
        <div class="qty-control">
          <button data-qty="${p.lineId}" data-delta="-1">−</button>
          <b>${p.qty}</b>
          <button data-qty="${p.lineId}" data-delta="1">+</button>
        </div>
      </div>
      <div>
        <b>${money(effectivePrice(p) * p.qty)}</b><br>
        <button data-remove="${p.lineId}">REMOVE</button>
      </div>
    </div>
  `}).join("");

  let total = cart.reduce((n, p) => n + effectivePrice(p) * p.qty, 0);

  $("#orderSummary").innerHTML = `
    <h2>Order summary</h2>
    <div class="summary-row"><span>Subtotal</span><b>${money(total)}</b></div>
    <div class="summary-row total"><span>Total</span><b>${money(total)}</b></div>
    <a class="button dark" href="account.html?next=checkout.html">PROCEED TO CHECKOUT</a>
    <p class="subline">Manual bank transfer and receipt confirmation are available at checkout.</p>
  `;
}

function setupCategory() {
  let links = CATS.map(c =>
    `<a href="collection.html?category=${encodeURIComponent(c)}">${c}</a>`
  ).join("");

  let host = $("#categoryDrawerLinks");
  if (host) host.innerHTML = `<a href="collection.html">All products</a>${links}`;

  let side = $("#sideFilters");
  if (side) {
    side.innerHTML = CATS.map(c =>
      `<button class="filter-link" data-side-filter="${c}">${c}</button>`
    ).join("");
  }

  let mob = $("#mobileCategories");
  if (mob) {
    mob.innerHTML = ["All", ...CATS].map(c =>
      `<button data-mobile-filter="${c}">${c}</button>`
    ).join("");
  }

  let select = $("#adminCategory");
  if (select) {
    select.innerHTML = CATS.map(c => `<option>${c}</option>`).join("");
  }
}

function renderAdmin() {
  if (!$("#adminProductRows")) return;

  $("#statProducts").textContent = products.length;
  $("#statFeatured").textContent = products.filter(p => p.discount || p.bestseller || p.newarrival).length;
  $("#statOrders").textContent = orders.length;
  $("#statOutstanding").textContent = money(
    orders.reduce((n, o) => n + Math.max(0, o.total - (o.paid || 0)), 0)
  );

  $("#adminProductRows").innerHTML = products.map(p => `
    <tr>
      <td><b>${p.name}</b></td>
      <td>${p.category}</td>
      <td>${money(effectivePrice(p))}</td>
      <td>${p.discountPercent || 0}%</td>
      <td>${p.archived ? "Archived" : p.active ? "Active" : "Hidden"}</td>
      <td>
        <button data-edit="${p.id}">EDIT</button>
        <button data-archive="${p.id}">${p.archived ? "RESTORE" : "ARCHIVE"}</button>
        <button data-delete="${p.id}">DELETE</button>
      </td>
    </tr>
  `).join("");

  [
    ["discount", "Discounted products"],
    ["bestseller", "Best sellers"],
    ["newarrival", "New arrivals"]
  ].forEach(([key, label]) => {
    let host = $("#placement-" + (key === "newarrival" ? "new" : key));
    if (!host) return;
    host.innerHTML = `
      <select data-placement="${key}">
        <option value="">Assign product</option>
        ${products.filter(p => !p.archived).map(p => `<option value="${p.id}">${p.name}</option>`).join("")}
      </select>
      <div>
        ${products.filter(p => p[key]).map(p => `
          <div class="placement-list">${p.name} <button data-unfeature="${p.id}" data-key="${key}">REMOVE</button></div>
        `).join("")}
      </div>
    `;
  });

  renderOrders();
  renderCustomers();

  let f = $("#bankSettingsForm");
  if (f) {
    Object.keys(bank).forEach(k => {
      if (f.elements[k]) f.elements[k].value = bank[k] || "";
    });
  }
}

function renderOrders() {
  let host = $("#adminOrders");
  if (!host) return;

  if (!orders.length) {
    host.innerHTML = "<p>No customer orders have been submitted in this browser yet.</p>";
    return;
  }

  host.innerHTML = orders.map(o => `
    <article class="admin-order">
      <div>
        <b>${o.customer.name}</b>
        <p>${o.id} · ${new Date(o.createdAt).toLocaleString()}</p>
        <p>${o.items.map(i => `${i.name} × ${i.qty}`).join(", ")}</p>
        <b>Total ${money(o.total)} · Confirmed ${money(o.paid)} · Awaiting confirmation ${money(o.pendingAmount || 0)} · Balance ${money(o.total - o.paid - (o.pendingAmount || 0))}</b>
        <p>Payment: ${o.paymentType} · Status: ${o.status}</p>
        <p>Confirmed: ${money(o.paid)} · Awaiting confirmation: ${money(o.pendingAmount || 0)}</p>
        <p>Receipt: ${o.receiptName || "Not uploaded"}</p>
        ${o.paymentHistory?.map(h => `
          <p>Additional transfer: ${money(h.amount)} · ${h.receiptName || "No receipt"} ${h.receiptData ? `<a href="${h.receiptData}" target="_blank">VIEW RECEIPT</a>` : ""}</p>
        `).join("") || ""}
        ${o.receiptData ? `<a href="${o.receiptData}" target="_blank" rel="noopener">VIEW RECEIPT</a>` : ""}
      </div>
      <div class="admin-order-actions">
        <select data-order-status="${o.id}">
          <option ${o.status === "Awaiting verification" ? "selected" : ""}>Awaiting verification</option>
          <option ${o.status === "Payment confirmed" ? "selected" : ""}>Payment confirmed</option>
          <option ${o.status === "Part-paid" ? "selected" : ""}>Part-paid</option>
          <option ${o.status === "Completed" ? "selected" : ""}>Completed</option>
          <option ${o.status === "Dispatched" ? "selected" : ""}>Dispatched</option>
          <option ${o.status === "Overdue" ? "selected" : ""}>Overdue</option>
        </select>
        <button data-confirm-payment="${o.id}">CONFIRM RECEIPT PAYMENT</button>
      </div>
    </article>
  `).join("");
}

function renderCustomers() {
  let host = $("#adminCustomers");
  if (!host) return;

  host.innerHTML = customers.map((c, i) => `
    <button class="customer-row" data-customer="${i}">
      <b>${c.name}</b>
      <span>${c.email} · ${c.phone}</span>
    </button>
  `).join("") || "<p>No customers recorded yet. Customer records are created when checkout is submitted.</p>";
}

function renderCustomerDetail(index) {
  let c = customers[index];
  let host = $("#customerDetail");
  if (!c || !host) return;

  let co = orders.filter(o => o.customer.email.toLowerCase() === c.email.toLowerCase());

  host.hidden = false;
  host.innerHTML = `
    <button data-close-customer>Close details</button>
    <h3>${c.name}</h3>
    <p>${c.email}<br>${c.phone}<br>${c.address}</p>
    <h4>Orders and payment history</h4>
    ${co.map(o => `
      <article class="admin-order">
        <div>
          <b>${o.id}</b>
          <p>${o.items.map(i => i.name).join(", ")}</p>
          <p>Total: ${money(o.total)} · Confirmed: ${money(o.paid)} · Pending: ${money(o.pendingAmount || 0)} · Remaining: ${money(o.total - o.paid - (o.pendingAmount || 0))}</p>
          <p>${o.status}</p>
          <p>${o.schedule?.map(x => `${x.number}: ${money(x.amount)} · ${new Date(x.dueDate).toLocaleDateString()} · ${x.status}`).join("<br>") || "Full payment"}</p>
        </div>
        <button data-record-payment="${o.id}">RECORD INSTALLMENT</button>
      </article>
      <form class="admin-form record-payment-form" data-payment-form="${o.id}" hidden>
        <label>Amount received (₦)<input name="amount" type="number" min="1" max="${o.total - o.paid - (o.pendingAmount || 0)}" required></label>
        <label>Transfer receipt<input name="receipt" type="file" accept="image/*,.pdf"></label>
        <button class="button dark">SAVE PAYMENT RECORD</button>
      </form>
    `).join("") || "<p>No orders yet.</p>"}
  `;
}

function resetProductForm() {
  let f = $("#productForm");
  if (!f) return;

  f.reset();
  f.elements.id.value = "";
  f.elements.active.checked = true;
  f.elements.minDeposit.value = 25000;
  f.elements.maxDeposit.value = 60000;
  f.elements.minPeriods.value = 2;
  f.elements.maxPeriods.value = 6;
  $("#productFormTitle").textContent = "Add a product";
  $("#imagePreview").innerHTML = "";
  $("#variantFields").innerHTML = "";
}

function addVariantBlock(v = { name: "", options: [""], extraPrices: [] }) {
  let host = $("#variantFields");
  if (!host) return;

  let wrap = document.createElement("div");
  wrap.className = "variant-editor";
  wrap.innerHTML = `
    <label>Variety name<input class="variant-name" value="${v.name || ""}" placeholder="e.g. Length, Lace type, Density"></label>
    <div class="variant-options">
      ${(v.options || [""]).map((x, i) => `
        <label>Option<input class="variant-option" value="${x}" placeholder="e.g. 12 inches">
          <small>Optional extra price (₦)</small>
          <input class="variant-extra" type="number" min="0" value="${Number(v.extraPrices?.[i] || 0) || ""}" placeholder="0">
        </label>
      `).join("")}
    </div>
    <button type="button" class="button outline add-option">ADD OPTION</button>
    <button type="button" class="text-button remove-variant">REMOVE VARIETY</button>
  `;
  host.append(wrap);
}

function collectVariants() {
  return [...document.querySelectorAll(".variant-editor")].map(v => ({
    name: v.querySelector(".variant-name").value.trim(),
    options: [...v.querySelectorAll(".variant-option")].map(x => x.value.trim()).filter(Boolean),
    extraPrices: [...v.querySelectorAll(".variant-extra")].map(x => Number(x.value || 0))
  })).filter(v => v.name);
}

function plannedDueDate(unit, step) {
  let d = new Date();
  let day = d.getDate();

  if (unit === "weeks") {
    d.setDate(d.getDate() + 7 * step);
  } else {
    d.setDate(1);
    d.setMonth(d.getMonth() + step);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }

  return d;
}

async function saveOrderToSupabase(order, customer, receiptFile, checkoutToken) {
  const client = window.kemoluxSupabase;
  if (!client) throw new Error('Supabase is not connected. Add the project URL and public anon/publishable key before accepting orders.');
  const { data: { session }, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session) throw new Error('Please sign in before placing your order.');
  const uid = session.user.id;
  const receiptBytes = await receiptFile.arrayBuffer();
  const receiptHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', receiptBytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const {data: priorReceipt,error: priorReceiptError} = await client.from('kemolux_payments').select('id,order_id').eq('receipt_sha256',receiptHash).limit(1).maybeSingle();
  if (priorReceiptError) throw priorReceiptError;
  if (priorReceipt) throw new Error('This receipt file has already been submitted for another payment. Please upload the correct, unused receipt.');
  if ((session.user.email || '').toLowerCase() !== customer.email.toLowerCase()) {
    throw new Error('Please check out using the email address of your signed-in KÉMOLUX account.');
  }
  const { error: customerError } = await client.from('kemolux_customers').upsert({
    id: uid, full_name: customer.name, email: customer.email, phone: customer.phone,
    delivery_address: customer.address
  }, { onConflict: 'id' });
  if (customerError) throw customerError;

  const { data: saved, error: orderError } = await client.from('kemolux_orders').insert({
    checkout_token: checkoutToken,
    customer_id: uid, customer_name: customer.name, customer_email: customer.email,
    customer_phone: customer.phone, delivery_address: customer.address,
    payment_type: order.paymentType, order_total: order.total, verified_paid: 0,
    pending_verification: order.pendingAmount, order_status: 'Awaiting verification'
  }).select('id').single();
  if (orderError) {
    // A second click / retry with the same token resolves to the original order.
    if (orderError.code === '23505') {
      const {data: existing, error: lookupError} = await client.from('kemolux_orders').select('id').eq('checkout_token', checkoutToken).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing?.id) return {saved:true,id:existing.id,duplicate:true};
    }
    throw orderError;
  }
  const orderId = saved.id;
  const itemRows = await Promise.all(order.items.map(async i => {
    let image = i.image || '';
    if (i.imageKey) image = await getProductImage(i.imageKey) || '';
    if (typeof image === 'string' && image.startsWith('idb:')) image = await getProductImage(image.slice(4)) || '';
    if (typeof image === 'string' && image.startsWith('blob:')) image = '';
    return { order_id: orderId, product_id: null, product_title: i.name, quantity: i.qty, unit_price: i.unitPrice,
      line_total: Number(i.unitPrice) * Number(i.qty), product_image_url: image || null,
      selected_varieties: i.selectedVarieties || i.selectedVariants || [] };
  }));
  const { data: insertedItems, error: itemsError } = await client.from('kemolux_order_items').insert(itemRows).select('id,line_total');
  if (itemsError) throw itemsError;

  const ext = (receiptFile.name.split('.').pop() || 'bin').toLowerCase();
  const receiptPath = `${uid}/${orderId}/initial-${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await client.storage.from('payment-receipts').upload(receiptPath, receiptFile, {
    contentType: receiptFile.type || 'application/octet-stream', upsert: false
  });
  if (uploadError) throw uploadError;

  const totalLine = insertedItems.reduce((n, i) => n + Number(i.line_total), 0);
  let distributed = 0;
  const paymentRows = insertedItems.map((item, index) => {
    const amount = index === insertedItems.length - 1
      ? Number((order.pendingAmount - distributed).toFixed(2))
      : Number((order.pendingAmount * Number(item.line_total) / totalLine).toFixed(2));
    distributed += amount;
    const paymentRow = { order_id: orderId, order_item_id: item.id, amount, receipt_path: receiptPath,
      receipt_file_name: receiptFile.name, payment_kind: 'initial', verification_status: 'Awaiting verification' };
    if (index === 0) paymentRow.receipt_sha256 = receiptHash;
    return paymentRow;
  }).filter(p => p.amount > 0);
  const { error: paymentError } = await client.from('kemolux_payments').insert(paymentRows);
  if (paymentError) throw paymentError;

  if (order.schedule?.length) {
    const scheduleRows = [];
    for (const item of insertedItems) {
      const share = Number(item.line_total) / totalLine;
      let allocated = 0;
      order.schedule.forEach((x, index) => {
        const amount = index === order.schedule.length - 1
          ? Number(((order.total - order.pendingAmount) * share - allocated).toFixed(2))
          : Number(((order.total - order.pendingAmount) * share / order.schedule.length).toFixed(2));
        allocated += amount;
        scheduleRows.push({ order_id: orderId, order_item_id: item.id,
          sequence_number: x.number, due_at: new Date(x.dueDate).toISOString().slice(0,10),
          amount, status: 'Due' });
      });
    }
    const { error: scheduleError } = await client.from('kemolux_installment_schedule').insert(scheduleRows);
    if (scheduleError) throw scheduleError;
  }
  return { saved: true, id: orderId };
}

function setupCheckout() {
  let form = $("#checkoutForm");
  if (!form) return;

  let total = cart.reduce((n, p) => n + effectivePrice(p) * p.qty, 0);

  let summary = $("#checkoutSummary");
  if (summary) {
    summary.innerHTML = cart.map(p => `
      <div class="summary-row"><span>${p.name} × ${p.qty}<small>${(p.selectedVariants||[]).map(v=>`${v.name}: ${v.value}`).join(" · ")}</small></span><b>${money(effectivePrice(p) * p.qty)}</b></div>
    `).join("") + `
      <div class="summary-row total"><span>Total</span><b>${money(total)}</b></div>
    `;
  }

  $("#bankNameDisplay").textContent = bank.bankName || "Bank details will be updated by KÉMOLUX";
  $("#accountNumberDisplay").textContent = bank.accountNumber || "Account number not yet provided";
  $("#accountNameDisplay").textContent = bank.accountName || "";

  let pay = $("#paymentType");
  let fields = $("#installmentFields");
  let dep = $("#initialPayment");
  let period = $("#periodCount");
  let preview = $("#schedulePreview");

  let min = cart.reduce((n, p) => n + (Number(p.minDeposit || 25000) * p.qty), 0);
  let max = cart.reduce((n, p) => n + (Number(p.maxDeposit || p.price) * p.qty), 0);
  min = Math.min(min, total);
  max = Math.min(Math.max(min, max), total);

  let minP = Math.max(1, ...cart.map(p => Number(p.minPeriods || 2)));
  let maxP = Math.min(36, ...cart.map(p => Number(p.maxPeriods || 6)));
  if (maxP < minP) maxP = minP;

  let units = [...new Set(cart.map(p => p.periodUnit || "weeks"))];
  let unit = units.length === 1 ? units[0] : "both";

  $("#minimumDeposit").textContent = money(min);
  $("#depositRangeNote").textContent = `Choose an initial payment from ${money(min)} to ${money(max)}. Rules are set per product by KÉMOLUX.`;

  dep.min = min;
  dep.max = max;
  dep.value = min;

  let options = "";
  if (unit === "weeks" || unit === "both") {
    for (let n = minP; n <= maxP; n++) {
      options += `<option value="weeks:${n}">${n} ${n === 1 ? "week" : "weeks"}</option>`;
    }
  }
  if (unit === "months" || unit === "both") {
    for (let n = minP; n <= maxP; n++) {
      options += `<option value="months:${n}">${n} ${n === 1 ? "month" : "months"}</option>`;
    }
  }
  period.innerHTML = options;

  function update() {
    let isInst = pay.value === "installment";
    fields.hidden = !isInst;

    let first = isInst ? Number(dep.value || min) : total;
    let remaining = Math.max(0, total - first);
    let [u, n] = period.value ? period.value.split(":") : ["weeks", String(minP)];
    let count = Number(n || minP);
    let each = count ? remaining / count : remaining;

    if (preview) {
      preview.innerHTML = isInst ? `
        <div class="schedule-total"><span>Order total</span><b>${money(total)}</b></div>
        <div><span>Pay now</span><b>${money(first)}</b></div>
        <div><span>Remaining balance</span><b>${money(remaining)}</b></div>
        <div><span>Remaining ${u}</span><b>${count} equal payments</b></div>
        <div class="schedule-dates">
          ${Array.from({ length: count }, (_, i) => `
            <p>Payment ${i + 1} · ${plannedDueDate(u, i + 1).toLocaleDateString()} · <b>${money(i === count - 1 ? remaining - each * (count - 1) : each)}</b></p>
          `).join("")}
        </div>
        <p>First payment is due now. The remaining balance is divided equally across ${count} ${u}.</p>
      ` : "";
    }

    let due = $("#amountDuePanel");
    if (due) {
      due.innerHTML = `
        <div class="summary-row total"><span>Transfer amount now</span><b>${money(first)}</b></div>
      `;
    }
  }

  pay.addEventListener("change", update);
  dep.addEventListener("input", update);
  period.addEventListener("change", update);
  update();

  let checkoutSubmitting = false;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (checkoutSubmitting) return;
    if (!cart.length) { toast("Your shopping bag is empty"); return; }

    const f = e.currentTarget;
    const submitButton = f.querySelector('button[type="submit"]');
    const unlock = () => {
      checkoutSubmitting = false;
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = submitButton.dataset.originalText || "SUBMIT ORDER AND RECEIPT";
      }
    };
    checkoutSubmitting = true;
    if (submitButton) {
      submitButton.dataset.originalText = submitButton.textContent;
      submitButton.disabled = true;
      submitButton.textContent = "PROCESSING ORDER…";
    }

    const fd = new FormData(f);
    const type = fd.get("paymentType");
    const first = type === "installment" ? Number(dep.value) : total;
    if (type === "installment" && (first < min || first > max)) {
      dep.setCustomValidity(`Choose an amount between ${money(min)} and ${money(max)}.`);
      dep.reportValidity(); unlock(); return;
    }
    dep.setCustomValidity("");
    const file = $("#receiptFile").files[0];
    if (!file) { toast("Please upload your transfer receipt"); unlock(); return; }

    let receiptData;
    try {
      receiptData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    } catch (_) { toast("Could not read receipt file."); unlock(); return; }

    const schedule = [];
    if (type === "installment") {
      const [u,n] = period.value.split(":");
      const count = Number(n);
      const balance = total - first;
      const per = balance / count;
      for (let i=1;i<=count;i++) {
        const dueDate = plannedDueDate(u,i);
        schedule.push({number:i,amount:i===count?Math.round(balance-per*(count-1)):Math.round(per),dueDate:dueDate.toISOString(),status:"Due"});
      }
    }
    const customer = {
      name: String(fd.get("name")||"").trim(),
      email: String(fd.get("email")||"").trim(),
      phone: String(fd.get("phone")||"").trim(),
      address: String(fd.get("address")||"").trim()
    };
    const order = {
      id:"AL"+Date.now(),customer,
      items:cart.map(p=>({id:p.id,name:p.name,qty:p.qty,unitPrice:effectivePrice(p),image:p.image||p.images?.[0]||'',imageKey:p.imageKeys?.[0]||'',selectedVarieties:p.selectedVariants||p.selectedVarieties||[]})),
      total,paid:0,pendingAmount:first,remaining:total-first,paymentType:type,
      period:type==="installment"?period.value:"full",schedule,receiptName:file.name,receiptData,
      paymentHistory:[{amount:first,receiptName:file.name,receiptData,submittedAt:new Date().toISOString(),status:"Awaiting verification",kind:"initial"}],
      status:"Awaiting verification",createdAt:new Date().toISOString()
    };
    const tokenKey="kemolux_checkout_token";
    let checkoutToken=sessionStorage.getItem(tokenKey);
    if(!checkoutToken){checkoutToken=crypto.randomUUID();sessionStorage.setItem(tokenKey,checkoutToken);}

    try {
      const cloud=await saveOrderToSupabase(order,customer,file,checkoutToken);
      if(cloud.duplicate){toast("This order has already been received. Check your account orders.");location.href="account.html#orders";return;}
      order.cloudOrderId=cloud.id;
      orders.unshift(order);
    } catch(cloudError) {
      console.error("Supabase order sync failed",cloudError);
      toast("Order was not placed: "+cloudError.message);
      unlock(); return;
    }

    if(bank.formspreeEndpoint){
      const notice=new FormData();
      notice.append("subject",`New KÉMOLUX order ${order.id}`);
      notice.append("order_id",order.id);
      notice.append("customer_name",customer.name);
      notice.append("customer_email",customer.email);
      notice.append("customer_phone",customer.phone);
      notice.append("delivery_address",customer.address);
      notice.append("items",order.items.map(i=>`${i.name} x ${i.qty}`).join(", "));
      notice.append("order_total",String(total));
      notice.append("payment_type",type);
      notice.append("amount_paid_now",String(first));
      notice.append("status",order.status);
      try {
        const response=await fetch(bank.formspreeEndpoint,{method:"POST",body:notice,headers:{Accept:"application/json"}});
        if(!response.ok)throw new Error("Formspree rejected the order notification");
      } catch(err){console.error("Order notification failed",err);toast("Order saved, but email notification failed. Check the Formspree endpoint.");}
    }
    const ci=customers.findIndex(c=>c.email.toLowerCase()===customer.email.toLowerCase());
    if(ci<0)customers.push(customer);else customers[ci]=customer;
    cart=[];sessionStorage.removeItem(tokenKey);persist();
    toast("Your order and receipt have been submitted");
    setTimeout(()=>{location.href="account.html#orders";},1000);
  });
}

function renderSharedFooter() {
  document.querySelectorAll("footer.footer").forEach(x => x.remove());
  if (document.body.dataset.page === "admin") return;

  let footer = document.createElement("footer");
  footer.className = "footer";
  footer.innerHTML = `
    <div class="footer-main">
      <div>
        <a class="brand footer-brand" href="index.html">KÉMOLUX</a>
<a href="admin.html">Store admin</a>
      </div>
      <div>
        <b>EXPLORE</b>
        <a href="collection.html">All products</a>
        <a href="wishlist.html">Wishlist</a>
        <a href="account.html">My account</a>
      </div>
      <div>
        <b>YOUR ORDER</b>
        <a href="cart.html">Shopping bag</a>
        <a href="account.html#orders">Order history</a>
        <a href="account.html#payments">Payment plans</a>
      </div>
      <div>
        <b>CONNECT</b>
        <a href="#" data-whatsapp>WhatsApp</a>
        <a href="#" data-instagram>Instagram</a>
        <a href="mailto:kemoluxwears@gmail.com">Email</a>
    
      </div>
    </div>
    <div class="footer-bottom">
      <span>© ${new Date().getFullYear()} KÉMOLUX. ALL RIGHTS RESERVED.</span>
      <span>BUILT BY <a href='www.noctech.online'>NOCTECH.</a></span>
    </div>
  `;
  document.body.append(footer);
}

document.addEventListener("click", async e => {
  let open = e.target.closest("[data-open-product]");
  if (open && !e.target.closest("[data-add],[data-wish],[data-remove-wish]")) {
    let p = products.find(x => String(x.id) === open.dataset.openProduct) ||
            wishlist.find(x => String(x.id) === open.dataset.openProduct);
    if (p) openProductModal(p);
    return;
  }

  if (e.target.closest("[data-close-product]")) {
    closeProductModal();
    return;
  }

  let galleryThumb = e.target.closest("[data-gallery-image]");
  if (galleryThumb) {
    const modal = $("#productModal");
    const product = products.find(x => String(x.id) === String(modal?.dataset.product));
    const index = Number(galleryThumb.dataset.galleryImage);
    const src = product?.images?.[index];
    if (src && $("#modalMainImage")) $("#modalMainImage").src = src;
    document.querySelectorAll(".modal-image-thumb").forEach((b, i) => b.classList.toggle("active", i === index));
    return;
  }

  let modalAdd = e.target.closest("[data-modal-add]");
  if (modalAdd) {
    let c = modalSelection();
    if (c) {
      let old = cart.find(x =>
        String(x.id) === String(c.p.id) &&
        cartLineId(x.id, x.selectedVariants || []) === cartLineId(c.p.id, c.selected)
      );
      old ? old.qty++ : cart.push({ ...c.p, lineId:`line-${crypto.randomUUID()}`, price: c.price, discountPercent: 0, selectedVariants: c.selected, qty: 1 });
      persist();
      renderCart();
      toast("Your item has been added to cart");
      closeProductModal();
    }
    return;
  }

  let modalWish = e.target.closest("[data-modal-wish]");
  if (modalWish) {
    let p = products.find(x => String(x.id) === String(modalWish.dataset.modalWish));
    if (p && !wishlist.some(x => String(x.id) === String(p.id))) wishlist.push(p);
    persist();
    renderWishlist();
    toast("Your item has been added to wishlist");
    return;
  }

  let removeWish = e.target.closest("[data-remove-wish]");
  if (removeWish) {
    wishlist = wishlist.filter(x => String(x.id) !== String(removeWish.dataset.removeWish));
    persist();
    renderWishlist();
    toast("Your item has been removed from wishlist");
    return;
  }

  let add = e.target.closest("[data-add]");
  if (add) {
    let p = products.find(x => String(x.id) === String(add.dataset.add)) ||
            wishlist.find(x => String(x.id) === String(add.dataset.add));
    if (!p) return;

    if ((p.variants || []).some(v => v.name && v.options?.length)) {
      openProductModal(p);
      return;
    }

    let chosen = [];
    let old = cart.find(x =>
      String(x.id) === String(p.id) &&
      cartLineId(x.id, x.selectedVariants || []) === cartLineId(p.id, chosen)
    );
    old ? old.qty++ : cart.push({ ...p, lineId:`line-${crypto.randomUUID()}`, price: effectivePrice(p), discountPercent: 0, selectedVariants: chosen, qty: 1 });
    persist();
    renderCart();
    toast("Your item has been added to cart");
    return;
  }

  let w = e.target.closest("[data-wish]");
  if (w) {
    let p = products.find(x => String(x.id) === String(w.dataset.wish));
    if (!p) return;

    if (wishlist.some(x => String(x.id) === String(p.id))) {
      wishlist = wishlist.filter(x => String(x.id) !== String(p.id));
      toast("Your item has been removed from wishlist");
    } else {
      wishlist.push(p);
      toast("Your item has been added to wishlist");
    }
    persist();
    renderWishlist();
    return;
  }

  let rm = e.target.closest("[data-remove]");
  if (rm) {
    cart = cart.filter(p => String(p.lineId) !== String(rm.dataset.remove));
    persist();
    renderCart();
    return;
  }

  let qty = e.target.closest("[data-qty]");
  if (qty) {
    let p = cart.find(x => String(x.lineId) === String(qty.dataset.qty));
    if (p) {
      p.qty += Number(qty.dataset.delta);
      if (p.qty < 1) cart = cart.filter(x => String(x.lineId) !== String(p.lineId));
      persist();
      renderCart();
    }
    return;
  }

  let side = e.target.closest("[data-side-filter],[data-mobile-filter]");
  if (side) {
    let c = side.dataset.sideFilter || side.dataset.mobileFilter;
    let url = new URL(location.href);
    if (c === "All") url.searchParams.delete("category");
    else url.searchParams.set("category", c);
    url.searchParams.delete("tag");
    history.replaceState({}, "", url);

    document.querySelectorAll("[data-mobile-filter],[data-side-filter]").forEach(x => {
      x.classList.toggle("selected", (x.dataset.mobileFilter || x.dataset.sideFilter) === c);
    });

    renderCollection();
    return;
  }

  if (e.target.closest("[data-toggle-categories]")) $("#categoryDrawer")?.classList.toggle("open");
  if (e.target.closest("[data-close-drawer]")) $("#categoryDrawer")?.classList.remove("open");
  if (e.target.closest("[data-search-toggle]")) $("#searchBar")?.classList.toggle("open");

  let edit = e.target.closest("[data-edit]");
  if (edit) {
    let p = products.find(x => x.id === Number(edit.dataset.edit));
    let f = $("#productForm");
    if (!p || !f) return;

    Object.entries(p).forEach(([k, v]) => {
      if (f.elements[k] && f.elements[k].type !== "file") {
        if (f.elements[k].type === "checkbox") f.elements[k].checked = !!v;
        else f.elements[k].value = v ?? "";
      }
    });

    f.elements.minDeposit.value = p.minDeposit ?? 25000;
    f.elements.maxDeposit.value = p.maxDeposit ?? Math.min(p.price, 60000);
    f.elements.minPeriods.value = p.minPeriods ?? 2;
    f.elements.maxPeriods.value = p.maxPeriods ?? 6;
    f.elements.periodUnit.value = p.periodUnit ?? "weeks";

    $("#productFormTitle").textContent = "Edit product";
    $("#variantFields").innerHTML = "";
    (p.variants || []).forEach(v => addVariantBlock(v));
    $("#imagePreview").innerHTML = (p.images || []).map(src => `<img src="${src}" alt="Product image">`).join("");
    f.scrollIntoView({ behavior: "smooth" });
    return;
  }

  let ar = e.target.closest("[data-archive]");
  if (ar) {
    let p = products.find(x => x.id === Number(ar.dataset.archive));
    if (p) {
      p.archived = !p.archived;
      try { await saveProductToCloud(p); } catch(err) { p.archived = !p.archived; toast("Could not update product: "+err.message); return; }
    }
    persist();
    renderAdmin();
    renderCollection();
    renderHome();
    return;
  }

  let del = e.target.closest("[data-delete]");
  if (del) {
    const productId=Number(del.dataset.delete);
    const client=window.kemoluxSupabase;
    if(!client){toast("Supabase is not connected.");return;}
    const {error}=await client.from("kemolux_products").delete().eq("id",productId);
    if(error){toast("Product could not be deleted: "+error.message);return;}
    products = products.filter(p => p.id !== productId);
    persist();
    renderAdmin();
    renderHome();
    renderCollection();
    toast("Product deleted");
    return;
  }

  let un = e.target.closest("[data-unfeature]");
  if (un) {
    let p = products.find(x => x.id === Number(un.dataset.unfeature));
    if (p) {
      const previous=p[un.dataset.key]; p[un.dataset.key]=false;
      try { await saveProductToCloud(p); } catch(err) { p[un.dataset.key]=previous; toast("Could not update product: "+err.message); return; }
    }
    persist();
    renderAdmin();
    renderHome();
    return;
  }

  let cust = e.target.closest("[data-customer]");
  if (cust) {
    renderCustomerDetail(Number(cust.dataset.customer));
    return;
  }

  if (e.target.closest("[data-close-customer]")) $("#customerDetail").hidden = true;

  let rp = e.target.closest("[data-record-payment]");
  if (rp) {
    let f = document.querySelector(`[data-payment-form="${rp.dataset.recordPayment}"]`);
    if (f) f.hidden = !f.hidden;
    return;
  }

  let confirm = e.target.closest("[data-confirm-payment]");
  if (confirm) {
    let o = orders.find(x => x.id === confirm.dataset.confirmPayment);
    if (o) {
      o.status = "Payment confirmed";
      o.paid = Math.min(o.total, o.paid + (o.pendingAmount || 0));
      o.pendingAmount = 0;
      (o.paymentHistory || []).filter(h => h.status === "Awaiting verification").forEach(h => h.status = "Confirmed");

      let installmentPaid = (o.paymentHistory || []).filter(h => h.kind === "installment" && h.status === "Confirmed").reduce((n, h) => n + h.amount, 0);
      (o.schedule || []).forEach(x => {
        if (installmentPaid >= x.amount) {
          x.status = "Paid";
          installmentPaid -= x.amount;
        }
      });

      o.remaining = o.total - o.paid;
      persist();
      renderAdmin();
      toast("Payment marked as confirmed");
    }
    return;
  }

  let addO = e.target.closest(".add-option");
  if (addO) {
    let box = addO.previousElementSibling;
    let lab = document.createElement("label");
    lab.innerHTML = 'Additional option<input class="variant-option" placeholder="Enter option"><small>Optional extra price (₦)</small><input class="variant-extra" type="number" min="0" placeholder="0">';
    box.append(lab);
    return;
  }

  let remV = e.target.closest(".remove-variant");
  if (remV) {
    remV.closest(".variant-editor").remove();
    return;
  }
});

document.addEventListener("click", async e => {
  let choice = e.target.closest("[data-variant-choice]");
  if (choice) {
    let group = choice.dataset.variantChoice;
    document.querySelectorAll(`[data-variant-choice="${group}"]`).forEach(b => {
      b.classList.toggle("selected", b === choice);
      b.setAttribute("aria-pressed", b === choice ? "true" : "false");
    });

    let c = modalSelection();
    let out = $("#modalSelectedPrice");
    if (c && out) out.textContent = money(c.price);
  }
});

document.addEventListener("change", e => {
  if (e.target.matches("[data-modal-variant]")) {
    let c = modalSelection();
    let out = $("#modalSelectedPrice");
    if (c && out) out.textContent = money(c.price);
  }

  let sel = e.target.closest("[data-placement]");
  if (sel && sel.value) {
    let p = products.find(x => x.id === Number(sel.value));
    if (p) {
      p[sel.dataset.placement] = true;
      persist();
      renderAdmin();
      renderHome();
    }
  }

  let st = e.target.closest("[data-order-status]");
  if (st) {
    let o = orders.find(x => x.id === st.dataset.orderStatus);
    if (o) {
      o.status = st.value;
      persist();
      renderAdmin();
    }
  }
});

$("#catalogueSearch")?.addEventListener("input", renderCollection);
$("#sortProducts")?.addEventListener("change", renderCollection);
$("#globalSearch")?.addEventListener("input", e => location.href = "collection.html?q=" + encodeURIComponent(e.target.value));

$("#productImages")?.addEventListener("change", e => {
  let files = [...e.target.files];
  let host = $("#imagePreview");
  host.innerHTML = "";
  files.forEach(file => {
    let img = document.createElement("img");
    img.alt = file.name;
    let r = new FileReader();
    r.onload = () => img.src = r.result;
    r.readAsDataURL(file);
    host.append(img);
  });
});

async function compressProductImage(file) {
  return new Promise(resolve => {
    let img = new Image();
    let url = URL.createObjectURL(file);

    img.onload = () => {
      let scale = Math.min(1, 1000 / Math.max(img.width, img.height));
      let canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", .62));
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve("");
    };

    img.src = url;
  });
}

$("#productForm")?.addEventListener("submit", async e => {
  e.preventDefault();

  let f = e.target;
  let id = Number(f.elements.id.value);
  let old = products.find(p => p.id === id);
  let files = [...$("#productImages").files];
  let newImages = (await Promise.all(files.map(compressProductImage))).filter(Boolean);
  const productId = id || Date.now();
  const previousImages = old ? ((old.images && old.images.length) ? old.images : (old.image ? [old.image] : [])) : [];
  let uploadedImages = [];
  try {
    for (let i=0;i<newImages.length;i++) uploadedImages.push(await uploadProductImage(newImages[i], productId, i));
  } catch (err) {
    toast("Product photos could not be uploaded. Check the product-images storage bucket and policies.");
    console.error(err); return;
  }
  const images = [...previousImages, ...uploadedImages];
  const imageKeys = [];

  let p = {
    id: productId,
    name: f.elements.name.value.trim(),
    category: f.elements.category.value,
    price: Number(f.elements.price.value),
    image: images[0] || old?.image || "",
    images,
    imageKeys,
    description: f.elements.description.value,
    active: f.elements.active.checked,
    archived: false,
    discount: f.elements.discount.checked,
    discountPercent: Number(f.elements.discountPercent.value || 0),
    bestseller: f.elements.bestseller.checked,
    newarrival: f.elements.newarrival.checked,
    variants: collectVariants(),
    minDeposit: Math.min(Number(f.elements.minDeposit.value), Number(f.elements.price.value)),
    maxDeposit: Math.min(
      Math.max(
        Math.min(Number(f.elements.minDeposit.value), Number(f.elements.price.value)),
        Number(f.elements.maxDeposit.value)
      ),
      Number(f.elements.price.value)
    ),
    periodUnit: f.elements.periodUnit.value,
    minPeriods: Number(f.elements.minPeriods.value),
    maxPeriods: Number(f.elements.maxPeriods.value)
  };

  if (p.maxDeposit < p.minDeposit || p.minPeriods > p.maxPeriods || p.maxDeposit > p.price) {
    toast("Check the installment limits: maximum must be at least the minimum and no more than product price.");
    return;
  }

  try { await saveProductToCloud(p); }
  catch (err) { toast("Product was not saved to Supabase: " + err.message); console.error(err); return; }
  if (id) products = products.map(x => x.id === id ? p : x);
  else products.push(p);

  persist();
  renderAdmin();
  renderHome();
  renderCollection();
  resetProductForm();
  toast("Product saved");
});

$("#newProductButton")?.addEventListener("click", () => {
  resetProductForm();
  $("#productForm").scrollIntoView({ behavior: "smooth" });
});

$("#cancelProduct")?.addEventListener("click", resetProductForm);
$("#addVariant")?.addEventListener("click", () => addVariantBlock());

$("#bankSettingsForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  let f = e.target;

  bank = {
    bankName: f.elements.bankName.value.trim(),
    accountNumber: f.elements.accountNumber.value.trim(),
    accountName: f.elements.accountName.value.trim(),
    whatsapp: f.elements.whatsapp.value.trim(),
    instagram: f.elements.instagram.value.trim(),
    formspreeEndpoint: f.elements.formspreeEndpoint.value.trim()
  };

  const client=window.kemoluxSupabase;
  if(!client){$("#bankSettingsStatus").textContent="Supabase is not configured. Nothing was saved.";return;}
  const {data:userResult,error:userError}=await client.auth.getUser();
  if(userError){$("#bankSettingsStatus").textContent="Could not verify administrator: "+userError.message;return;}
  const user=userResult?.user;
  if(!user){$("#bankSettingsStatus").textContent="Please sign in as an administrator before saving bank details.";return;}
  const {error}=await client.from("kemolux_store_settings").upsert({
    setting_key:"store",
    setting_value:{
      bank_name:bank.bankName,
      account_number:bank.accountNumber,
      account_name:bank.accountName,
      whatsapp:bank.whatsapp,
      instagram:bank.instagram,
      formspree_endpoint:bank.formspreeEndpoint
    },
    updated_at:new Date().toISOString(),
    updated_by:user.id
  },{onConflict:"setting_key"});
  if(error){$("#bankSettingsStatus").textContent="Could not save shared settings: "+error.message;return;}
  $("#bankSettingsStatus").textContent="Bank details saved to Supabase for every customer.";
  toast("Shared bank details saved");
});

$("#newsletterForm")?.addEventListener("submit", e => {
  e.preventDefault();
  e.target.reset();
  toast("Thank you for subscribing");
});

$("#collectionNotifyForm")?.addEventListener("submit", async e => {
  e.preventDefault();

  let email = e.target.elements.email.value.trim().toLowerCase();
  const client=window.kemoluxSupabase;
  if(!client){toast("Sign-up is unavailable until the store database is connected.");return;}
  const {error:signupError}=await client.from("kemolux_notifications").upsert(
    {email,created_at:new Date().toISOString()},{onConflict:"email",ignoreDuplicates:true}
  );
  if(signupError){toast("Could not save your email. Please try again.");console.error(signupError);return;}

  if (bank.formspreeEndpoint) {
    let fd = new FormData();
    fd.append("subject", "KÉMOLUX collection notification signup");
    fd.append("email", email);

    try {
      let r = await fetch(bank.formspreeEndpoint, {
        method: "POST",
        body: fd,
        headers: { Accept: "application/json" }
      });
      if (!r.ok) throw new Error("Form submission failed");
      toast("You’re on the KÉMOLUX update list");
    } catch (err) {
      toast("Saved here, but email notification could not be sent");
    }
  } else {
    toast("Saved on this device. Add a Formspree endpoint in Admin settings for email notifications.");
  }

  e.target.reset();
});

document.querySelectorAll("[data-year]").forEach(e => e.textContent = new Date().getFullYear());

document.addEventListener("submit", async e => {
  let form = e.target.closest("[data-payment-form]");
  if (!form) return;

  e.preventDefault();

  let order = orders.find(o => o.id === form.dataset.paymentForm);
  let amount = Number(form.elements.amount.value);
  let file = form.elements.receipt.files[0];

  if (!order || amount <= 0 || amount > order.total - order.paid) {
    toast("Enter a valid amount up to the outstanding balance");
    return;
  }

  let receiptData = file ? await new Promise(resolve => {
    let r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(file);
  }) : null;

  order.paymentHistory = order.paymentHistory || [];
  order.paymentHistory.push({
    amount,
    receiptName: file?.name || "",
    receiptData,
    submittedAt: new Date().toISOString(),
    status: "Awaiting verification",
    kind: "installment"
  });

  order.pendingAmount = (order.pendingAmount || 0) + amount;
  order.remaining = order.total - order.paid - order.pendingAmount;

  let next = (order.schedule || []).find(x => x.status !== "Paid");
  if (next) next.status = "Submitted for verification";

  if (order.remaining <= 0) {
    order.remaining = 0;
    order.status = "Awaiting final verification";
  } else {
    order.status = "Part-paid";
  }

  persist();

  let idx = customers.findIndex(c => c.email.toLowerCase() === order.customer.email.toLowerCase());
  if (idx >= 0) renderCustomerDetail(idx);

  renderAdmin();
  toast("Installment record saved for review");
});

function renderAccountOrders() {
  // The cloud account dashboard owns its order/payment containers.
  if ($('#accountOrders') || $('#accountPayments')) return;
  let root = $("#orders");
  if (!root) return;

  root.innerHTML = '<h3>Order history</h3><p class="subline">Sign in with the email address used for checkout to view your orders and payment progress.</p>';

  let pay = $("#payments");
  if (pay) {
    pay.innerHTML = '<h3>Installment payments</h3><p class="subline">Your payment schedule and outstanding balances will appear here after sign-in.</p>';
  }
}

if (!$("#productModal")) {
  let m = document.createElement("div");
  m.id = "productModal";
  m.hidden = true;
  document.body.append(m);
}

renderSharedFooter();

document.querySelectorAll("[data-whatsapp]").forEach(e => e.href = bank.whatsapp || "https://wa.me/2340000000000");
document.querySelectorAll("[data-instagram]").forEach(e => e.href = bank.instagram || "https://instagram.com/");

setupCategory();
counts();
renderHome();
renderCollection();
renderWishlist();
renderCart();
renderAdmin();
renderAccountOrders();

// Load the shared catalogue and store settings from Supabase.
loadProductsFromSupabase();
setupCheckout();
loadStoreSettings().catch(err => { console.error("Store settings load failed:",err); bank={bankName:"",accountNumber:"",accountName:"",whatsapp:"",instagram:"",formspreeEndpoint:""}; setupCheckout(); });

if (document.body.dataset.page === "collection") {
  let q = new URLSearchParams(location.search);
  if (q.has("q")) $("#catalogueSearch").value = q.get("q");
  renderCollection();
}

if (document.body.dataset.page === "admin") {
  let f = $("#productForm");
  if (f) {
    f.elements.minDeposit.value = 25000;
    f.elements.maxDeposit.value = 60000;
    f.elements.minPeriods.value = 2;
    f.elements.maxPeriods.value = 6;
  }
}

const observer = new IntersectionObserver(entries => {
  entries.forEach(x => {
    if (x.isIntersecting) {
      x.target.classList.add("visible");
      observer.unobserve(x.target);
    }
  });
}, { threshold: .12 });

document.querySelectorAll(".reveal,.section-head").forEach(x => {
  x.classList.add("reveal");
  observer.observe(x);
});
