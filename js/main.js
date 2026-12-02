/* JasKar Supply: page logic. Data comes from window.API (js/api.js). Words come from window.t (js/i18n.js). */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rwf = n => new Intl.NumberFormat("en-RW").format(+n || 0) + " RWF";
const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch (e) { return d } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } } };
const C = window.CONFIG || {}, A = window.API;
const ERRMAP = [[/LOGIN_REQUIRED/, "e_login"], [/EMPTY_ORDER/, "e_empty"], [/NAME_PHONE_REQUIRED/, "e_namephone"], [/PRODUCT_NOT_FOUND/, "e_product"], [/BAD_SIZE/, "e_size"], [/NO_PAID_ORDER|INVALID_CODE/, "e_code"], [/SLOT_NOT_FOUND/, "e_slot_gone"], [/ALREADY_BOOKED/, "e_already"], [/SLOT_TAKEN/, "e_taken"], [/PAST_SLOT/, "e_past"]];
const friendly = e => {
  const m = String((e && e.message) || e);
  if (/schema cache|public\.slots|public\.events|open_slots|play_code|colour|sizes/i.test(m)) return t("e_db");
  if (/bucket not found/i.test(m)) return "Photo storage is not set up yet. Run supabase/update-4.sql in the Supabase SQL Editor (see SETUP.md).";
  for (const [re, k] of ERRMAP) if (re.test(m)) return t(k);
  if (!navigator.onLine || /failed to fetch|networkerror|load failed|network request failed/i.test(m)) return t("e_offline");
  if (/invalid login/i.test(m)) return t("e_badlogin"); if (/already (been )?registered/i.test(m)) return t("e_exists"); if (/row-level security|permission denied/i.test(m)) return t("e_perm");
  return m;
};
const fmtT = D.stamp, fmtD = D.short, pad = n => String(n).padStart(2, "0"), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const proof = o => `https://wa.me/${C.WA}?text=` + encodeURIComponent(`JasKar payment proof\nOrder code: ${o.code}\nName: ${o.customer_name}\nTotal: ${rwf(o.total_rwf)}${o.created_at ? `\nPlaced: ${fmtT(o.created_at)}` : ""}`);
const normSizes = s => [...new Set(String(s).split(/[,;\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean))].slice(0, 10).join(",");
const sizesOf = p => { const a = String(p.sizes ?? "S,M,L,XL").split(",").map(x => x.trim().toUpperCase()).filter(Boolean); return a.length ? [...new Set(a)] : ["ONE SIZE"] };
const pickSize = p => { const s = sizesOf(p), c = sel[p.id]; return s.includes(c) ? c : s.includes("M") ? "M" : s[0] };

let P = [], EV = [], cart = ls.get("srkCart", []), sel = {}, user = null, profile = null, orders = [], paid = false, isAdmin = false, mode = "login", atab = "orders", ofil = "pending", bks = [], pendN = 0;
const find = id => P.find(p => p.id === id);

/* ---------- shop + bag ---------- */
function shop() {
  $("#grid").innerHTML = P.map(p => { const sz = sizesOf(p), one = sz.length === 1 && sz[0] === "ONE SIZE", cur = pickSize(p); return `<div class="card"><div class="ph">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ""}<img loading="lazy" src="${esc(p.img || "assets/shorts.png")}" alt="${esc(p.name)}"></div><div class="nm">${esc(p.name)}</div><span class="note">${esc(p.note || "")}</span>${p.colour ? `<span class="note">${t("colour")}: ${esc(p.colour)}</span>` : ""}<div class="pr">${rwf(p.price)}</div>${one ? "" : `<div class="sz"><span class="note">${t("size")}</span>${sz.map(s => `<button data-p="${esc(p.id)}" data-s="${esc(s)}" class="${cur === s ? "on" : ""}">${esc(s)}</button>`).join("")}</div>`}<button class="add" data-a="${esc(p.id)}">${t("add_bag")}</button></div>` }).join("") || `<p class="mut">${t("no_products")}</p>`;
}
function bag() {
  $("#cnt").textContent = cart.reduce((a, c) => a + c.qty, 0); let tot = 0;
  $("#items").innerHTML = cart.map((c, i) => { const p = find(c.id); if (!p) return ""; tot += p.price * c.qty; return `<div class="ci"><span>${esc(p.name)}${c.size !== "ONE SIZE" ? " · " + esc(c.size) : ""}<br><span class="note">${rwf(p.price)}</span></span><span><button data-q="${i}" data-d="-1" aria-label="${t("less")}">−</button> ${c.qty} <button data-q="${i}" data-d="1" aria-label="${t("more")}">+</button></span></div>` }).join("") || `<p class="mut">${t("bag_empty")}</p>`;
  $("#tot").textContent = rwf(tot); ls.set("srkCart", cart); return tot;
}
$("#grid").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.s) { sel[b.dataset.p] = b.dataset.s; shop() } else if (b.dataset.a) { const p = find(b.dataset.a), id = p.id, size = pickSize(p), x = cart.find(c => c.id === id && c.size === size); x ? x.qty++ : cart.push({ id, size, qty: 1 }); bag(); drawer("cart") } };
$("#items").onclick = e => { const b = e.target.closest("button"); if (!b) return; const c = cart[b.dataset.q]; c.qty += +b.dataset.d; if (c.qty < 1) cart.splice(+b.dataset.q, 1); bag() };

/* ---------- coming events ---------- */
function evRender() {
  $("#evl").innerHTML = EV.map(x => `<article class="ev"><div class="evd"><b>${D.day(x.event_date)}</b><span>${esc(D.mon(x.event_date))}</span></div><div class="evb"><h3>${esc(x.title)}</h3><p class="mut">${esc(D.long(x.event_date))}${x.event_time ? " · " + esc(t("ev_at_time", { time: x.event_time })) : ""}${x.place ? " · " + esc(x.place) : ""}</p>${x.details ? `<p>${esc(x.details)}</p>` : ""}</div></article>`).join("") || `<p class="mut">${t("ev_none")}</p>`;
}
async function loadEvents() { try { EV = await A.events() } catch (e) { EV = [] } evRender() }

/* ---------- drawers and dialogs ---------- */
function drawer(id) { $$(".dr").forEach(d => d.classList.toggle("open", d.id === id && id !== null)); if (id === "acct") acct(); if (id === "admin") adm() }
const go = id => { $$("dialog[open]").forEach(d => d.close()); drawer(null); location.hash = id };
function gateShow(title, text, btns) {
  $("#gt").textContent = title; $("#gp").textContent = text;
  $("#gb").innerHTML = ""; (btns || []).forEach(b => { const el = document.createElement("button"); el.className = "btn " + (b.cls || ""); el.textContent = b.label; el.onclick = () => { $("#gate").close(); b.fn() }; $("#gb").append(el) });
  $("#gate").showModal();
}
$("#gx").onclick = () => $("#gate").close();
$("#bagBtn").onclick = () => drawer("cart"); $("#cx").onclick = () => drawer(null);
$("#acx").onclick = () => drawer(null); $("#ax").onclick = () => drawer(null);
$("#acctBtn").onclick = () => user ? drawer("acct") : openAuth("login");
$("#joinBtn").onclick = () => user ? drawer("acct") : openAuth("signup");
$("#admBtn").onclick = () => drawer("admin");
$("#howBtn").onclick = () => $("#how").showModal(); $("#howx").onclick = () => $("#how").close();
$("#trackBtn").onclick = () => user ? drawer("acct") : openAuth("login");

/* ---------- register / log in ---------- */
function authMode(m) {
  mode = m; $("#authT").textContent = t(m === "login" ? "auth_login" : "auth_join"); $("#afs").textContent = t(m === "login" ? "btn_login" : "btn_create");
  $$("#auth [data-su]").forEach(i => { i.hidden = m === "login"; i.required = m !== "login" });
  $("#afw").autocomplete = m === "login" ? "current-password" : "new-password";
  $$("#auth [data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m)); $("#afm").textContent = "";
}
function openAuth(m) {
  if (!A.ready) return gateShow(t("nc_title"), t("nc_text"), []);
  authMode(m || "login"); $("#auth").showModal();
}
$("#auth").addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (b) authMode(b.dataset.mode) });
$("#aux").onclick = () => $("#auth").close();
$("#af").onsubmit = async e => {
  e.preventDefault(); const m = $("#afm"); m.className = "msg"; m.textContent = t("wait");
  try {
    const em = $("#afe").value.trim(), pw = $("#afw").value;
    if (mode === "login") { await A.signIn(em, pw); $("#auth").close() }
    else { const r = await A.signUp(em, pw, $("#afn").value.trim(), $("#afp").value.trim()); if (r.session) $("#auth").close(); else { m.className = "msg ok"; m.textContent = t("check_email") } }
    if (m.className === "msg") m.textContent = "";
  } catch (x) { m.className = "msg err"; m.textContent = friendly(x) }
};
$("#jf").onsubmit = e => { e.preventDefault(); const em = $("#jfe").value.trim(); if (user) return drawer("acct"); openAuth("signup"); if (A.ready) $("#afe").value = em };

const admLabel = () => { $("#admBtn").textContent = pendN ? `OWNER PANEL (${pendN})` : "OWNER PANEL" };

/* ---------- "payment confirmed" notice for the customer ---------- */
function confCheck() {
  const box = $("#conf"), seen = ls.get("srkSeenPaid", []);
  const fresh = user ? orders.filter(o => o.status === "paid" && o.play_code && !seen.includes(o.id)) : [];
  if (!fresh.length) { box.hidden = true; return }
  const o = fresh[0];
  box.innerHTML = `<span><b>${t("c_title")}</b> ${t("c_body", { code: esc(o.code), pc: esc(o.play_code) })}</span><span class="bb"><button type="button" class="btn sm" data-book>${t("c_book")}</button><button type="button" class="btn sm" id="confx">${t("c_dismiss")}</button></span>`;
  box.hidden = false;
}
const markSeen = () => ls.set("srkSeenPaid", [...new Set([...ls.get("srkSeenPaid", []), ...orders.filter(o => o.status === "paid").map(o => o.id)])]);
$("#conf").addEventListener("click", e => { if (e.target.id === "confx" || e.target.closest("[data-book]")) { markSeen(); confCheck() } });
async function poll() {
  if (!user || document.hidden) return;
  try { const before = orders.filter(o => o.status === "paid").length; orders = await A.myOrders(user.id); bks = await A.myBookings(user.id); paid = orders.some(o => o.status === "paid"); confCheck(); if (orders.filter(o => o.status === "paid").length !== before) { bk(); if ($("#acct").classList.contains("open")) acct() } } catch (e) { }
}
setInterval(poll, 30000); document.addEventListener("visibilitychange", poll);

/* ---------- who is logged in ---------- */
async function refresh() {
  if (user) { try { profile = await A.profile(user.id); orders = await A.myOrders(user.id); bks = await A.myBookings(user.id) } catch (e) { console.warn(e) } } else { profile = null; orders = []; bks = [] }
  paid = orders.some(o => o.status === "paid"); isAdmin = !!profile && profile.role === "admin";
  document.body.classList.toggle("admin", isAdmin);
  if (isAdmin) { try { pendN = (await A.allOrders()).filter(o => o.status === "pending").length } catch (e) { } } else pendN = 0;
  admLabel(); topText();
  if (user) { if (!$("#cn").value) $("#cn").value = (profile && profile.full_name) || ""; if (!$("#cp").value) $("#cp").value = (profile && profile.phone) || "" }
  confCheck(); bk(); if ($("#acct").classList.contains("open")) acct();
}
function topText() { $("#acctTxt").textContent = t(user ? "account" : "login"); $("#joinBtn").hidden = !!user; $("#joinNav").hidden = !!user }

/* ---------- place an order ---------- */
$("#go").onclick = async () => {
  const m = $("#cm"), name = $("#cn").value.trim(), phone = $("#cp").value.trim(); m.className = "msg err";
  if (!cart.length) { m.textContent = t("e_empty"); return }
  if (!A.ready) { m.textContent = t("nc_text"); return }
  if (!user) { m.textContent = t("m_login_first"); openAuth("signup"); return }
  if (!name || !phone) { m.textContent = t("e_namephone"); return }
  m.className = "msg"; m.textContent = t("m_placing");
  try {
    const r = await A.createOrder(name, phone, cart.map(c => ({ product_id: c.id, size: c.size, qty: c.qty })));
    cart = []; bag(); m.textContent = "";
    const logo = '<img class="mtn" src="assets/mtn.png" alt="MTN MoMo">';
    $("#paybox").innerHTML = `<div class="li"><b>${t("pb_placed", { code: esc(r.code), time: esc(fmtT(new Date())) })}</b><span class="mut">${t("pb_pay", { total: rwf(r.total), logo, momo: `<b>${esc(C.PAY_INFO || "")}</b>` })}</span><a class="btn o" target="_blank" rel="noopener" href="${proof({ code: r.code, customer_name: name, total_rwf: r.total, created_at: new Date().toISOString() })}">${t("pb_btn")}</a><span class="mut">${t("pb_after")}</span></div>`;
    await refresh();
  } catch (x) { m.className = "msg err"; m.textContent = friendly(x) }
};

/* ---------- 1v1 calendar: pick a day, a time and a court from Jason's open slots ---------- */
let slots = [], cm = new Date(), selD = "", selS = "", selC = "";
const COURTS = C.COURTS || ["Rafiki Club", "Zaria Court", "Norvege Court", "Bugesera Court", "Gisimba Court", "Mpano Court"];
const courtSel = () => { const cs = [...new Set(slots.map(x => x.court))]; return cs.length > 1 ? `<label class="note" for="bkcourt" style="display:block;margin-top:16px">${t("bk_court")}</label><select id="bkcourt"><option value="">${t("bk_all")}</option>${cs.map(c => `<option${c === selC ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>` : "" };
const nowK = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 16);
const upcomingBk = () => bks.find(b => b.status === "booked" && (b.play_date + "T" + b.play_time) > nowK());
const myCode = () => { const o = orders.find(o => o.status === "paid" && o.play_code); return o ? o.play_code : "" };
function bkNotice() {
  const shopBtn = `<button type="button" class="btn o sm" data-go="shop">${t("shop_btn")}</button>`;
  if (!user) return `<p>${t("rem")} ${t("n_guest_tail")}</p><div class="bb">${shopBtn}<button type="button" class="btn sm" data-do="login">${t("tab_login")}</button><button type="button" class="btn sm" data-do="signup">${t("tab_reg")}</button></div>`;
  if (!paid) { const pe = orders.find(o => o.status === "pending"); return `<p>${t("rem")}${pe ? " " + t("n_pending", { code: esc(pe.code) }) : ""}</p><div class="bb">${shopBtn}</div>` }
  const up = upcomingBk();
  if (up) return `<p>${t("n_already", { when: esc(fmtD(up.play_date)) + " · " + esc(up.play_time) + (up.court ? ", " + esc(up.court) : "") })}</p>`;
  return `<p class="ok">${t("n_ready")}</p>`;
}
function calHTML() {
  const y = cm.getFullYear(), m = cm.getMonth(), off = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), now = new Date();
  const vis = selC ? slots.filter(x => x.court === selC) : slots, have = {}; vis.forEach(s => { have[s.play_date] = (have[s.play_date] || 0) + 1 }); const tdy = ymd(now);
  let cells = ""; for (let i = 0; i < off; i++) cells += "<span></span>";
  for (let d = 1; d <= days; d++) {
    const key = `${y}-${pad(m + 1)}-${pad(d)}`, n = have[key] || 0;
    cells += `<button type="button" class="day${n ? " has" : ""}${key === selD ? " on" : ""}${key === tdy ? " td" : ""}" data-d="${key}"${n ? "" : " disabled"} aria-label="${esc(D.long(key))}, ${n ? t("n_open", { n }) : t("n_none")}" aria-pressed="${key === selD}">${d}${n ? `<i>${n}</i>` : ""}</button>`;
  }
  const prevOk = new Date(y, m, 1) > new Date(now.getFullYear(), now.getMonth(), 1), list = selD ? vis.filter(s => s.play_date === selD) : [];
  return `${courtSel()}<div class="cal"><div class="cal-h"><button type="button" class="ib" data-m="-1" aria-label="${t("bk_prev")}"${prevOk ? "" : " disabled"}>‹</button><span>${esc(D.monthYear(y, m))}</span><button type="button" class="ib" data-m="1" aria-label="${t("bk_next")}">›</button></div>
<div class="cal-g">${D.wd2().map(w => `<span>${w}</span>`).join("")}${cells}</div></div>
<div class="note" style="margin-top:14px">${selD ? esc(t("bk_pick_time", { date: D.short(selD) })) : slots.length ? t("bk_pick_day") : t("bk_none")}</div>
<div class="sls">${list.map(s => `<button type="button" class="slot${s.slot_id === selS ? " on" : ""}" data-s="${esc(s.slot_id)}" aria-pressed="${s.slot_id === selS}"><b>${esc(s.play_time)}</b><span>${esc(s.court)}</span></button>`).join("")}</div>`;
}
function bkRender(reset) {
  const keep = !reset && $("#bkc") ? $("#bkc").value : myCode();
  $("#bkb").innerHTML = `<div class="notice">${bkNotice()}</div>${calHTML()}<form id="bkf" class="bk" style="margin-top:14px"><label class="note" for="bkc">${t("bk_code")}</label><input id="bkc" value="${esc(keep)}" placeholder="1V1-XXXXXX" autocomplete="off" autocapitalize="characters"><button class="btn o" type="submit">${t(user ? "bk_confirm" : "bk_login")}</button><div class="msg" id="bkm" role="status"></div></form>`;
}
async function openBk() {
  if (!A.ready) return gateShow(t("nc_title"), t("nc_text"), []);
  try { slots = await A.openSlots() } catch (e) { slots = [] }
  selD = ""; selS = ""; selC = ""; cm = slots[0] ? new Date(slots[0].play_date + "T00:00:00") : new Date(); cm.setDate(1);
  $("#bkb").innerHTML = ""; bkRender(true); $("#bkd").showModal();
}
function bk() { $("#bkbox").innerHTML = `<div class="notice"><p>${t("rem")}</p></div><button class="btn o" data-book>${t("open_cal")}</button>` }
document.addEventListener("click", e => {
  const b = e.target.closest("[data-book]"), g = e.target.closest("[data-go]"), a = e.target.closest("[data-do]");
  if (b) { e.preventDefault(); openBk() } else if (g) go(g.dataset.go); else if (a) { $$("dialog[open]").forEach(d => d.close()); openAuth(a.dataset.do) }
});
$("#bkd").addEventListener("click", e => {
  const d = e.target.closest("[data-d]"), m = e.target.closest("[data-m]"), s = e.target.closest("[data-s]");
  if (d) { selD = d.dataset.d; selS = ""; bkRender() } else if (m) { cm = new Date(cm.getFullYear(), cm.getMonth() + +m.dataset.m, 1); bkRender() } else if (s) { selS = s.dataset.s; bkRender() } else if (e.target.id === "bkx") $("#bkd").close();
});
$("#bkd").addEventListener("change", e => { if (e.target.id === "bkcourt") { selC = e.target.value; selD = ""; selS = ""; const f = slots.find(x => !selC || x.court === selC); if (f) { cm = new Date(f.play_date + "T00:00:00"); cm.setDate(1) } bkRender() } });
$("#bkd").addEventListener("submit", async e => {
  e.preventDefault(); const m = $("#bkm"); m.className = "msg";
  if (!user) { $("#bkd").close(); return openAuth("login") }
  if (!selS) { m.className = "msg err"; m.textContent = t("m_pick"); return }
  if (!$("#bkc").value.trim()) { m.className = "msg err"; m.textContent = t("m_code"); return }
  m.textContent = t("m_booking");
  try {
    await A.bookSlot($("#bkc").value.trim(), selS); const s = slots.find(x => x.slot_id === selS);
    slots = await A.openSlots(); selS = ""; await refresh(); bkRender(true);
    $("#bkm").className = "msg ok"; $("#bkm").textContent = t("m_booked", { when: `${fmtD(s.play_date)} · ${s.play_time}`, court: s.court });
  } catch (x) { m.className = "msg err"; m.textContent = friendly(x) }
});

/* ---------- my account ---------- */
async function acct() {
  const b = $("#acbody");
  if (!user) { b.innerHTML = `<p class="mut">${t("not_logged")}</p>`; return }
  const stl = s => t("st_" + s);
  b.innerHTML = `<p style="margin:0"><b>${esc((profile && profile.full_name) || t("member"))}</b><br><span class="mut">${esc(user.email || "")}</span></p>
<h3 class="sh">${t("my_orders")}</h3>${orders.map(o => `<div class="li"><div class="row"><span>${esc(o.code)}</span><span class="badge ${esc(o.status)}">${esc(stl(o.status))}</span></div><span class="mut">${rwf(o.total_rwf)} · ${esc(fmtT(o.created_at))}</span>${o.status === "pending" ? `<a class="btn" target="_blank" rel="noopener" href="${proof(o)}">${t("pb_btn")}</a>` : ""}${o.status === "paid" && o.play_code ? `<div class="code"><span class="note">${t("your_code")}</span><b>${esc(o.play_code)}</b><button class="btn o sm" data-book>${t("book_with")}</button></div><span class="mut" style="font-size:13px">${t("code_reuse")}</span>` : ""}</div>`).join("") || `<p class="mut">${t("no_orders")}</p>`}
<h3 class="sh">${t("my_bookings")}</h3>${bks.map(x => `<div class="li"><div class="row"><span>${esc(fmtD(x.play_date))} · ${esc(x.play_time)}</span><span class="badge ${esc(x.status)}">${esc(stl(x.status))}</span></div>${x.court ? `<span class="mut">${esc(x.court)}</span>` : ""}</div>`).join("") || `<p class="mut">${t("no_bookings")}</p>`}
<button class="btn" id="lo">${t("logout")}</button>`;
}
$("#acbody").addEventListener("click", async e => { if (e.target.id === "lo") { await A.signOut(); user = null; await refresh(); drawer(null) } });

/* ---------- owner panel: orders, bookings, schedule, products, events (English) ---------- */
const waTo = ph => { let d = String(ph || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "250" + d.slice(1); else if (d.length === 9) d = "250" + d; return d };
const siteUrl = () => location.origin + location.pathname.replace(/index\.html$/, "");
const courtChips = target => `<div class="bb">${COURTS.map(c => `<button type="button" class="btn sm" data-court="${esc(c)}" data-target="${target}">${esc(c)}</button>`).join("")}</div>`;
const pRow = p => `<div class="ap" data-id="${esc(p.id)}"><div class="pimg"><img src="${esc(p.img || "assets/shorts.png")}" alt="" width="64" height="64"><label class="btn sm">CHANGE PHOTO<input type="file" accept="image/*" data-file hidden></label></div><input data-f="name" value="${esc(p.name)}" aria-label="Name"><div class="r2"><input data-f="price" type="number" min="0" value="${+p.price || 0}" aria-label="Price in RWF"><input data-f="colour" value="${esc(p.colour || "")}" aria-label="Colour" placeholder="Colour"></div><input data-f="sizes" value="${esc(p.sizes ?? "S,M,L,XL")}" aria-label="Sizes" placeholder="Sizes, e.g. S, M, L, XL"><div class="r2"><input data-f="tag" value="${esc(p.tag || "")}" aria-label="Tag" placeholder="Tag (optional)"><input data-f="note" value="${esc(p.note || "")}" aria-label="Details" placeholder="Details (optional)"></div><input data-f="img" type="hidden" value="${esc(p.img || "")}"><label class="note"><input type="checkbox" data-f="active" ${p.active ? "checked" : ""} style="width:auto;min-height:0"> SHOWN ON THE SITE</label><div class="r2"><button class="btn o" data-save>SAVE</button><button class="btn" data-del>DELETE</button></div><div class="msg"></div></div>`;
const oCard = o => `<div class="li" data-oid="${esc(o.id)}"><div class="row"><span>${esc(o.code)}</span><span class="badge ${esc(o.status)}">${esc(o.status === "pending" ? "UNCONFIRMED" : o.status.toUpperCase())}</span></div>
<span class="mut">${esc(o.customer_name)} · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a> · ${esc(fmtT(o.created_at))}</span>
<span class="mut">${(o.items || []).map(i => `${esc(i.qty)} x ${esc(i.name)} (${esc(i.size)})`).join(", ")} · <b>${rwf(o.total_rwf)}</b></span>
${o.play_code ? `<div class="code"><span class="note">1V1 CODE</span><b>${esc(o.play_code)}</b><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${waTo(o.phone)}?text=${encodeURIComponent(`Hi ${o.customer_name}, your JasKar payment is confirmed. Your 1v1 code is ${o.play_code}. Book your slot here: ${siteUrl()}`)}">SEND CODE ON WHATSAPP</a></div>` : ""}
<div class="r2">${o.status === "pending" ? '<button class="btn o sm" data-os="paid">CONFIRM PAYMENT</button><button class="btn sm" data-os="cancelled">CANCEL ORDER</button>' : o.status === "paid" ? '<button class="btn sm" data-os="pending">MARK AS UNCONFIRMED</button><button class="btn sm" data-os="cancelled">CANCEL ORDER</button>' : '<button class="btn sm" data-os="pending">REOPEN</button>'}</div><div class="msg"></div></div>`;
async function adm() {
  const b = $("#abody"); b.innerHTML = '<p class="mut">Loading…</p>';
  try {
    const os = await A.allOrders(); pendN = os.filter(o => o.status === "pending").length; admLabel();
    $$("#admin [data-tab]").forEach(x => x.classList.toggle("on", x.dataset.tab === atab));
    $("#admin [data-tab=orders]").textContent = pendN ? `ORDERS (${pendN} TO CONFIRM)` : "ORDERS";
    if (atab === "orders") {
      const noCode = os.some(o => o.status === "paid" && !("play_code" in o));
      const cnt = k => os.filter(o => k === "all" || o.status === k).length;
      const list = os.filter(o => ofil === "all" || o.status === ofil).sort((a, z) => ofil === "pending" ? new Date(a.created_at) - new Date(z.created_at) : new Date(z.created_at) - new Date(a.created_at));
      b.innerHTML = (noCode ? `<p class="msg err">${esc(t("e_db"))}</p>` : "") + `<div class="tabs">${["pending", "paid", "cancelled", "all"].map(k => `<button class="btn sm${ofil === k ? " on" : ""}" data-of="${k}">${k === "pending" ? "UNCONFIRMED" : k.toUpperCase()} (${cnt(k)})</button>`).join("")}</div>` + (list.map(oCard).join("") || `<p class="mut">No ${ofil === "all" ? "" : (ofil === "pending" ? "unconfirmed " : ofil + " ")}orders.</p>`);
    } else if (atab === "bookings") {
      const bs = await A.allBookings(), om = Object.fromEntries(os.map(o => [o.id, o])), tdy = ymd(new Date()), key = x => x.play_date + x.play_time;
      const up = bs.filter(x => x.status === "booked" && x.play_date >= tdy).sort((a, z) => key(a).localeCompare(key(z))), rest = bs.filter(x => !up.includes(x)).sort((a, z) => key(z).localeCompare(key(a)));
      const card = x => { const o = om[x.order_id]; return `<div class="li" data-bid="${esc(x.id)}"><div class="row"><span>${esc(fmtD(x.play_date))} · ${esc(x.play_time)}</span><span class="badge ${esc(x.status)}">${esc(x.status.toUpperCase())}</span></div><span class="mut">${esc(x.court || "")} · ${esc(x.name)}${o ? ` · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a> · ${esc(o.play_code || "")}` : ""}</span>${x.status === "booked" ? '<button class="btn sm" data-cancel>CANCEL BOOKING</button>' : ""}</div>` };
      b.innerHTML = `<h3 class="sh">UPCOMING (${up.length})</h3>${up.map(card).join("") || '<p class="mut">No upcoming bookings.</p>'}<h3 class="sh">PAST AND CANCELLED</h3>${rest.map(card).join("") || '<p class="mut">None.</p>'}`;
    } else if (atab === "schedule") {
      const ss = await A.allSlots(), bs = await A.allBookings(), booked = {}; bs.filter(x => x.status === "booked" && x.slot_id).forEach(x => booked[x.slot_id] = x.name);
      const courts = [...new Set([...COURTS, ...ss.map(s => s.court)])];
      b.innerHTML = `<p class="mut" style="margin:0;font-size:13px">Add the days, times and court when Jason is free. Only open slots are shown to customers.</p><form id="sf" class="bk"><label class="note" for="sd">DATE</label><input id="sd" type="date" required min="${ymd(new Date())}"><label class="note" for="sc">COURT / PLACE</label><input id="sc" list="cl" placeholder="e.g. Court A" required value="${esc(ls.get("srkCourt", ""))}">${courtChips("sc")}<datalist id="cl">${courts.map(c => `<option value="${esc(c)}">`).join("")}</datalist><label class="note" for="st">TIMES (comma separated)</label><input id="st" placeholder="10:00, 12:00, 16:00" required><label class="note" for="sr">REPEAT EVERY WEEK FOR</label><select id="sr">${[1, 2, 3, 4, 6, 8, 12].map(n => `<option value="${n}">${n === 1 ? "this date only" : n + " weeks"}</option>`).join("")}</select><button class="btn o" type="submit">ADD SLOTS</button><div class="msg" id="sm" role="status"></div></form>
<h3 class="sh">UPCOMING SLOTS (${ss.length})</h3>${ss.map(s => `<div class="li" data-sid="${esc(s.id)}"><div class="row"><span>${esc(fmtD(s.play_date))} · ${esc(s.play_time)} · ${esc(s.court)}</span><span class="badge ${booked[s.id] ? "booked" : "pending"}">${booked[s.id] ? "BOOKED" : "OPEN"}</span></div>${booked[s.id] ? `<span class="mut">${esc(booked[s.id])}</span>` : '<button class="btn sm" data-delslot>DELETE SLOT</button>'}</div>`).join("") || '<p class="mut">No slots yet. Add your first ones above.</p>'}`;
    } else if (atab === "events") {
      const es = await A.allEvents();
      b.innerHTML = `<p class="mut" style="margin:0;font-size:13px">Events appear in the "Coming events" section until their date has passed.</p><form id="evf" class="bk"><label class="note" for="evt">TITLE</label><input id="evt" required placeholder="e.g. Summer 3v3 tournament"><label class="note" for="evd">DATE</label><input id="evd" type="date" required min="${ymd(new Date())}"><label class="note" for="evi">TIME (optional)</label><input id="evi" placeholder="15:00"><label class="note" for="evp">PLACE (optional)</label><input id="evp" placeholder="e.g. Zaria Court">${courtChips("evp")}<label class="note" for="evx">DETAILS (optional)</label><input id="evx" placeholder="A short description"><button class="btn o" type="submit">ADD EVENT</button><div class="msg" id="evm" role="status"></div></form>
<h3 class="sh">EVENTS (${es.length})</h3>${es.map(x => `<div class="li" data-eid="${esc(x.id)}"><div class="row"><span>${esc(x.title)}</span><span class="badge ${x.event_date >= ymd(new Date()) ? "booked" : "cancelled"}">${x.event_date >= ymd(new Date()) ? "UPCOMING" : "PAST"}</span></div><span class="mut">${esc(fmtD(x.event_date))}${x.event_time ? " · " + esc(x.event_time) : ""}${x.place ? " · " + esc(x.place) : ""}</span><button class="btn sm" data-delev>DELETE EVENT</button></div>`).join("") || '<p class="mut">No events yet. Add your first one above.</p>'}`;
    } else {
      b.innerHTML = `<form id="npf" class="ap bk"><h3 class="sh" style="margin:0">ADD A PRODUCT</h3><input id="npn" placeholder="Product name" required><div class="r2"><input id="npp" type="number" min="0" placeholder="Price in RWF" required><input id="npc" placeholder="Colour (e.g. Black)"></div><input id="nps" placeholder="Sizes (e.g. S, M, L, XL)" value="S, M, L, XL"><input id="npd" placeholder="Details (optional)"><label class="btn sm">CHOOSE A PHOTO<input type="file" id="npi" accept="image/*" hidden></label><span class="mut" id="npfn" style="font-size:13px"></span><button class="btn o" type="submit">ADD PRODUCT</button><div class="msg" id="npm" role="status"></div></form><h3 class="sh">YOUR PRODUCTS</h3>` + (await A.adminProducts()).map(pRow).join("");
    }
  } catch (e) { b.innerHTML = `<p class="msg err">${esc(friendly(e))}</p>` }
}
const normTime = x => { const m = String(x).trim().match(/^(\d{1,2})[:h.]?(\d{2})$/); if (!m || +m[1] > 23 || +m[2] > 59) return null; return `${pad(+m[1])}:${m[2]}` };
$("#admin").addEventListener("click", async e => {
  const cb = e.target.closest("[data-court]"); if (cb) { $("#" + (cb.dataset.target || "sc")).value = cb.dataset.court; return }
  const tb = e.target.closest("[data-tab]"), of = e.target.closest("[data-of]"); if (tb) { atab = tb.dataset.tab; return adm() } if (of) { ofil = of.dataset.of; return adm() }
  const row = e.target.closest(".ap[data-id]"), li = e.target.closest("[data-oid]"), bid = e.target.closest("[data-bid]"), sid = e.target.closest("[data-sid]"), eid = e.target.closest("[data-eid]");
  try {
    if (li && e.target.closest("[data-os]")) { const st = e.target.closest("[data-os]").dataset.os; await A.setOrderStatus(li.dataset.oid, st); if (st === "paid") ofil = "paid"; await adm(); await refresh(); return }
    if (row && e.target.matches("[data-save]")) {
      const v = f => row.querySelector(`[data-f=${f}]`), m = row.querySelector(".msg");
      await A.saveProduct({ id: row.dataset.id, name: v("name").value.trim(), price_rwf: Math.max(0, Math.round(+v("price").value || 0)), colour: v("colour").value.trim(), sizes: normSizes(v("sizes").value), tag: v("tag").value.trim(), note: v("note").value.trim(), img: v("img").value.trim() || "assets/shorts.png", active: v("active").checked });
      m.className = "msg ok"; m.textContent = "Saved."; P = await A.products(); shop(); bag();
    }
    if (row && e.target.matches("[data-del]") && confirm("Delete this product?")) { await A.deleteProduct(row.dataset.id); P = await A.products(); shop(); bag(); adm() }
    if (bid && e.target.matches("[data-cancel]") && confirm("Cancel this booking? The slot becomes free again.")) { await A.setBookingStatus(bid.dataset.bid, "cancelled"); adm() }
    if (sid && e.target.matches("[data-delslot]")) { await A.deleteSlot(sid.dataset.sid); adm() }
    if (eid && e.target.matches("[data-delev]") && confirm("Delete this event?")) { await A.deleteEvent(eid.dataset.eid); await loadEvents(); adm() }
  } catch (x) { const m = (li || row || e.target.closest("div"))?.querySelector(".msg"); if (m) { m.className = "msg err"; m.textContent = friendly(x) } else alert(friendly(x)) }
});
$("#admin").addEventListener("change", async e => {
  if (e.target.id === "npi") { $("#npfn").textContent = e.target.files[0] ? e.target.files[0].name : ""; return }
  if (e.target.matches("[data-file]") && e.target.files[0]) {
    const row = e.target.closest(".ap"), m = row.querySelector(".msg"); m.className = "msg"; m.textContent = "Uploading photo…";
    try { const url = await A.uploadImage(e.target.files[0]); row.querySelector("[data-f=img]").value = url; row.querySelector(".pimg img").src = url; m.className = "msg ok"; m.textContent = "Photo uploaded. Press SAVE." } catch (x) { m.className = "msg err"; m.textContent = friendly(x) }
  }
});
$("#admin").addEventListener("submit", async e => {
  e.preventDefault();
  if (e.target.id === "sf") {
    const m = $("#sm"); m.className = "msg err";
    const times = $("#st").value.split(/[,\s;]+/).filter(Boolean).map(normTime); if (!times.length || times.includes(null)) { m.textContent = "Times look like 10:00, 12:30, 16:00."; return }
    const court = $("#sc").value.trim(), [y, mo, d] = $("#sd").value.split("-").map(Number), n = +$("#sr").value, rows = [];
    for (let w = 0; w < n; w++) { const day = ymd(new Date(y, mo - 1, d + 7 * w)); [...new Set(times)].forEach(x => rows.push({ play_date: day, play_time: x, court })) }
    try { await A.addSlots(rows); ls.set("srkCourt", court); await adm(); $("#sm").className = "msg ok"; $("#sm").textContent = `Added up to ${rows.length} slots (duplicates are skipped).` } catch (x) { m.textContent = friendly(x) }
  } else if (e.target.id === "evf") {
    const m = $("#evm"); m.className = "msg err"; const tm = $("#evi").value.trim(), nt = tm ? normTime(tm) : ""; if (tm && !nt) { m.textContent = "Time looks like 15:00."; return }
    try { await A.saveEvent({ title: $("#evt").value.trim(), event_date: $("#evd").value, event_time: nt || null, place: $("#evp").value.trim(), details: $("#evx").value.trim() }); await loadEvents(); await adm(); $("#evm").className = "msg ok"; $("#evm").textContent = "Event added. It now shows in Coming events." } catch (x) { m.textContent = friendly(x) }
  } else if (e.target.id === "npf") {
    const m = $("#npm"); m.className = "msg"; m.textContent = "Adding…";
    try {
      const f = $("#npi").files[0]; const img = f ? await A.uploadImage(f) : "assets/shorts.png";
      await A.saveProduct({ name: $("#npn").value.trim(), price_rwf: Math.max(0, Math.round(+$("#npp").value || 0)), colour: $("#npc").value.trim(), sizes: normSizes($("#nps").value), tag: "", note: $("#npd").value.trim(), img, active: true, sort: 50 });
      P = await A.products(); shop(); bag(); await adm(); $("#npm").className = "msg ok"; $("#npm").textContent = "Product added. It now shows in the shop.";
    } catch (x) { m.className = "msg err"; m.textContent = friendly(x) }
  }
});

/* ---------- phone menu ---------- */
$("#menu").onclick = () => { const o = $("#nav").classList.toggle("open"); $("#menu").setAttribute("aria-expanded", o) };
$("#nav").addEventListener("click", e => { if (e.target.closest("a") && !e.target.closest("#joinNav")) { $("#nav").classList.remove("open"); $("#menu").setAttribute("aria-expanded", "false") } });

/* ---------- light / dark mode (light is the default) ---------- */
const root = document.documentElement;
function setTheme(x) { root.dataset.theme = x; ls.set("srkTheme", x); $("#thm").setAttribute("aria-label", t(x === "dark" ? "theme_to_light" : "theme_to_dark")); $("#thm").setAttribute("aria-pressed", x === "dark") }
$("#thm").onclick = () => setTheme(root.dataset.theme === "dark" ? "light" : "dark");
$("#joinNav").onclick = e => { e.preventDefault(); $("#nav").classList.remove("open"); $("#menu").setAttribute("aria-expanded", "false"); user ? drawer("acct") : openAuth("signup") };
$("#joinTile").onclick = e => { e.preventDefault(); user ? drawer("acct") : openAuth("signup") };

/* ---------- hero slideshow: each slide stays for its data-ms time (the JK pants slide stays longest) ---------- */
const sls = $$(".sl"), dts = $$(".dt"), rm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let si = 0, tmr, paused = rm;
function queue() { clearTimeout(tmr); if (!paused && !document.hidden) tmr = setTimeout(() => show(si + 1), +sls[si].dataset.ms) }
function show(i) { si = (i + sls.length) % sls.length; sls.forEach((s, k) => s.classList.toggle("on", k === si)); dts.forEach((d, k) => { d.classList.toggle("on", k === si); d.setAttribute("aria-current", k === si) }); queue() }
function ppLabel() { $("#pp").textContent = paused ? "▶" : "❚❚"; $("#pp").setAttribute("aria-label", t(paused ? "slide_play" : "slide_pause")) }
$("#pp").onclick = () => { paused = !paused; ppLabel(); queue() }; dts.forEach((d, k) => d.onclick = () => show(k));
document.addEventListener("visibilitychange", queue);

/* ---------- top bar messages: arrows change them, and they also rotate by themselves ---------- */
const AN = ["ann1", "ann2"]; let ai = 0, atm;
function ann(i) { ai = (i + AN.length) % AN.length; $("#at").textContent = t(AN[ai]) }
function atStart() { clearInterval(atm); if (!rm) atm = setInterval(() => ann(ai + 1), 6000) }
$("#ap").onclick = () => { ann(ai - 1); atStart() }; $("#an").onclick = () => { ann(ai + 1); atStart() };
$(".bar").onmouseenter = () => clearInterval(atm); $(".bar").onmouseleave = atStart;

/* ---------- language: English, French, Kinyarwanda ---------- */
function renderStatic() {
  $("#how3").textContent = t("how3", { momo: C.PAY_INFO || "" });
  dts.forEach((d, k) => d.setAttribute("aria-label", t("photo_n", { n: k + 1 })));
  $("#lang").value = LANG(); ppLabel(); ann(ai); topText(); setTheme(root.dataset.theme === "dark" ? "dark" : "light");
}
$("#lang").onchange = e => setLang(e.target.value);
document.addEventListener("langchange", () => {
  renderStatic(); shop(); bag(); evRender(); bk(); authMode(mode);
  if ($("#bkd").open) bkRender(); if ($("#acct").classList.contains("open")) acct(); confCheck();
});

/* ---------- app (PWA): saved copy for offline use, "Install the app" button, offline notice ---------- */
if ("serviceWorker" in navigator && location.protocol !== "file:") addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => { }));
let deferred = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iosLike = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instDismissed = () => Date.now() - ls.get("srkInstX", 0) < 7 * 864e5;
const canInstall = () => !standalone && (deferred || iosLike);
const instShow = () => { const c = canInstall(); $("#instBtn").hidden = !c; $("#instNav").hidden = !c; $("#instBar").hidden = !c || instDismissed() };
async function instDo() { if (deferred) { deferred.prompt(); try { await deferred.userChoice } catch (e) { } deferred = null; instShow() } else gateShow(t("install_title"), t("install_ios"), []) }
addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; instShow() });
addEventListener("appinstalled", () => { deferred = null; instShow() });
$("#instBtn").onclick = instDo; $("#instNow").onclick = instDo;
$("#instNav").onclick = e => { e.preventDefault(); $("#nav").classList.remove("open"); $("#menu").setAttribute("aria-expanded", "false"); instDo() };
$("#instX").onclick = () => { ls.set("srkInstX", Date.now()); instShow() };
const offl = () => { $("#off").hidden = navigator.onLine };
addEventListener("online", offl); addEventListener("offline", offl); offl(); instShow();

/* ---------- start ---------- */
applyI18n(); renderStatic(); atStart(); queue();
(async () => { P = await A.products(); shop(); bag(); bk(); loadEvents(); await A.onAuth(async u => { user = u; await refresh() }) })();
$$(".waL").forEach(a => a.href = "https://wa.me/" + (C.WA || ""));
