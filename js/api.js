/* All talking to Supabase lives here. The page (main.js) only calls window.API. */
(function () {
  const C = window.CONFIG || {};
  const ready = !!(window.supabase && C.SUPABASE_URL && C.SUPABASE_KEY && !/YOUR-/.test(C.SUPABASE_URL + C.SUPABASE_KEY));
  const sb = ready ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY) : null;
  const must = r => { if (r.error) throw r.error; return r.data; };
  const mapP = r => ({ id: r.id, name: r.name, tag: r.tag, note: r.note, colour: r.colour || "", sizes: r.sizes ?? "S,M,L,XL", price: r.price_rwf, img: r.img, active: r.active, sort: r.sort });
  const API = {
    ready,
    async products(all) {
      if (sb) {
        try {
          let q = sb.from("products").select("*").order("sort").order("created_at");
          if (!all) q = q.eq("active", true);
          return must(await q).map(mapP);
        } catch (e) { console.warn("products:", e); }
      }
      try { return (await (await fetch("products.json")).json()).map((p, i) => ({ colour: "", sizes: "S,M,L,XL", ...p, id: String(p.id || i), active: true })); } catch (e) { return []; }
    },
    adminProducts() { return this.products(true); },
    async onAuth(cb) {
      if (!sb) return cb(null);
      sb.auth.onAuthStateChange((_e, s) => setTimeout(() => cb(s ? s.user : null), 0));
      const { data } = await sb.auth.getSession();
      cb(data.session ? data.session.user : null);
    },
    async signUp(email, password, name, phone) {
      const d = must(await sb.auth.signUp({ email, password, options: { data: { full_name: name, phone } } }));
      return { session: d.session };
    },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async profile(uid) { return must(await sb.from("profiles").select("*").eq("id", uid).single()); },
    async myOrders(uid) { return must(await sb.from("orders").select("*").eq("user_id", uid).order("created_at", { ascending: false })); },
    async myBookings(uid) { return must(await sb.from("bookings").select("*").eq("user_id", uid).order("play_date", { ascending: false })); },
    async createOrder(name, phone, items) {
      const d = must(await sb.rpc("create_order", { p_name: name, p_phone: phone, p_items: items }));
      const r = Array.isArray(d) ? d[0] : d; return { code: r.out_code, total: r.out_total };
    },
    async openSlots() { return must(await sb.rpc("open_slots")) || []; },
    async bookSlot(code, slotId) { return must(await sb.rpc("book_slot", { p_code: code, p_slot: slotId })); },
    /* owner only (the database refuses these for everyone else) */
    async saveProduct(p) {
      const row = { name: p.name, tag: p.tag, note: p.note, colour: p.colour || "", sizes: p.sizes || "S,M,L,XL", price_rwf: p.price_rwf, img: p.img, active: p.active };
      if (p.sort != null) row.sort = p.sort;
      return p.id ? must(await sb.from("products").update(row).eq("id", p.id)) : must(await sb.from("products").insert(row));
    },
    async deleteProduct(id) { must(await sb.from("products").delete().eq("id", id)); },
    async events() {
      if (!sb) return [];
      const d = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
      return must(await sb.from("events").select("*").gte("event_date", d).order("event_date").order("event_time"));
    },
    async allEvents() { return must(await sb.from("events").select("*").order("event_date", { ascending: false })); },
    async saveEvent(e) {
      const row = { title: e.title, event_date: e.event_date, event_time: e.event_time || null, place: e.place || "", details: e.details || "" };
      return e.id ? must(await sb.from("events").update(row).eq("id", e.id)) : must(await sb.from("events").insert(row));
    },
    async deleteEvent(id) { must(await sb.from("events").delete().eq("id", id)); },
    /* owner only: shrink a product photo and put it in the public "product-images" bucket */
    async uploadImage(file) {
      const blob = await new Promise((res, rej) => {
        const img = new Image(), u = URL.createObjectURL(file);
        img.onload = () => { const k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error("Could not read that picture")), "image/jpeg", 0.86) };
        img.onerror = () => rej(new Error("Could not read that picture")); img.src = u;
      });
      const path = `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const up = await sb.storage.from("product-images").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      return sb.storage.from("product-images").getPublicUrl(path).data.publicUrl;
    },
    async allOrders() { return must(await sb.from("orders").select("*").order("created_at", { ascending: false })); },
    async setOrderStatus(id, status) { return must(await sb.from("orders").update({ status }).eq("id", id).select().single()); },
    async allSlots() {
      const d = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      return must(await sb.from("slots").select("*").gte("play_date", d).order("play_date").order("play_time"));
    },
    async addSlots(rows) { must(await sb.from("slots").upsert(rows, { onConflict: "play_date,play_time,court", ignoreDuplicates: true })); },
    async deleteSlot(id) { must(await sb.from("slots").delete().eq("id", id)); },
    async allBookings() { return must(await sb.from("bookings").select("*").order("play_date", { ascending: false })); },
    async setBookingStatus(id, status) { must(await sb.from("bookings").update({ status }).eq("id", id)); }
  };
  window.API = window.__MOCK_API__ || API;
})();
