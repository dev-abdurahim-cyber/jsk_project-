# JasKar Supply: setup guide (Supabase)

You need about 20 minutes. Everything here is free to start.

## 1. Your Supabase project and keys
1. Your project already exists. Its address (Project URL) is on the project home page with a **Copy** button.
2. Open **Settings > API Keys** (left menu, near the bottom) and find the tab **Publishable and secret API keys**.
   - If you see a **Create new API keys** button, click it. It is safe and does not break anything.
   - Copy the **Publishable key**. It starts with `sb_publishable_`. It is meant to be public.
   - NEVER put the **Secret key** (`sb_secret_...`) or the old `service_role` key on the website.

## 2. Create the database
1. In Supabase, open **SQL Editor > New query**.
2. Open `supabase/schema.sql`, copy everything, paste it, and press **Run**. It creates the tables, the security rules, the order and booking functions, and 3 starter products.
3. Run it only once. If you must start over, delete the tables first.
4. Then open `supabase/update-4.sql`, copy everything, paste it into a NEW query and press **Run**. This adds the 1v1 codes, the schedule (days, times and courts) and the booking rules. It is safe to run more than once.

## 3. Turn on email login
1. Open **Authentication > Providers** and make sure **Email** is enabled.
2. While you are only testing, you can switch off **Confirm email** so new accounts can log in immediately. Turn it back on before you go live.
3. Open **Authentication > URL Configuration** and set **Site URL** to the address where your site will live (for example your GitHub Pages address).

## 4. Add your details to the site
Open `js/config.js` and replace:
- `SUPABASE_URL` (already filled in with your project address; check it matches the Copy button) and `SUPABASE_KEY` (paste your publishable key)
- `WA` with your WhatsApp number (country code first, no +)
- `PAY_INFO` with your MoMo / Airtel Money number and account name (customers see this after ordering)
- `SLOTS` with the 1v1 start times you offer

## 5. Make yourself the owner
1. Put the site online (step 6), open it and **Register** with your own email.
2. In Supabase **SQL Editor**, run (use your email):
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'YOUR-EMAIL@example.com');
   ```
3. Refresh the site. An **OWNER PANEL** button appears in the header (only for you).

## 6. Try it on your computer, then put it online
**Test on your computer first.** Open a terminal inside the `srk-site` folder and run:
```
python3 -m http.server 8000
```
Then open http://localhost:8000 in your browser. In Supabase, go to **Authentication > URL Configuration** and set **Site URL** to `http://localhost:8000` while testing.

**When it works, put it online:** upload the whole folder (keep the folders exactly as they are) to GitHub Pages or any web host, and change the **Site URL** in Supabase to your real address. Supabase login needs a web address like these, not the file opened straight from your folder.

## How it works day to day
1. A visitor registers (free), adds shorts to the bag and presses **Place order**. They see the time the order was placed and your MTN MoMo code, pay, and tap **Send payment proof on WhatsApp** to send the screenshot.
2. You open **OWNER PANEL > ORDERS**. The **UNCONFIRMED** list shows every order waiting for payment (the owner button also shows how many). Compare the screenshot with the order (amount, phone, time) and press **CONFIRM PAYMENT**.
3. Confirming creates the customer's **1v1 code** (like `1V1-K7M2QX`) straight away. The customer's page shows a **Payment confirmed** pop-up with the code (within about 30 seconds, or when they reopen the site), the code stays in **Account**, and you can press **SEND CODE ON WHATSAPP** on the order.
4. **OWNER PANEL > SCHEDULE**: add Jason's open times (date, court or place, times, and how many weeks to repeat). Tap a court name (Rafiki Club, Zaria Court, Norvege Court, Bugesera Court, Gisimba Court, Mpano Court) to fill the court box, or type a new one. Customers only ever see these open times, and can filter them by court.
5. The customer presses **Book a 1v1**, which opens a calendar. Only the days Jason is free are clickable. They pick a day, a time and a court, enter the 1v1 code (it is filled in for them) and confirm. Playing is free with no time limit. The code works for every future booking, so nobody has to buy shorts again. Each member can hold one upcoming 1v1 at a time.
6. **OWNER PANEL > BOOKINGS** lists upcoming bookings. Cancelling a booking frees the slot.
7. **OWNER PANEL > PRODUCTS** sets names, prices (RWF), tags and photos. Prices are read from the database when an order is placed, so nobody can change a price in their browser.

## Languages, events and products (new)
- **Languages:** visitors choose **EN / FR / RW** (English, French, Kinyarwanda) in the header. The choice is remembered. The words live in `js/i18n.js`. Please ask a Kinyarwanda speaker to read the Kinyarwanda (`rw`) texts once, because they were written by an assistant. The owner panel stays in English.
- **Coming events:** OWNER PANEL > EVENTS. Add a title, date, optional time, place and details. Events show in the "Coming events" section until their date has passed.
- **Products:** OWNER PANEL > PRODUCTS > ADD A PRODUCT. Set the name, price (RWF), colour, sizes (for example `S, M, L, XL`, or `M, L`) and choose a photo from your computer. Customers only see the sizes you set. Each colour is its own product (for example "Night Short, Black" and "Night Short, Cream").
- **Photos** are stored in the Supabase bucket `product-images`, created by `update-4.sql`. Pictures are shrunk to 1200 px before upload.

## Install as an app (PWA)
JasKar can be installed on a phone like an app, with its own icon and full-screen window.
- **Install bar:** when a phone or computer can install the app, a bar at the top says "Get the JasKar app" with an **Install** button. Visitors can close it with × (it stays away for a week). There is also an **Install the app** link in the footer and in the phone menu.
- **Android (Chrome):** press **Install** on the bar, or open the browser menu and tap **Install app**.
- **iPhone (Safari only):** tap the Share button, then **Add to Home Screen**. The footer's **Install the app** link shows these steps.
- **Instagram or Facebook in-app browsers cannot install.** Tell people to open the link in Chrome or Safari first.
- **Offline:** the shop opens without internet and shows a notice. Ordering, login and booking always need internet.
- **Updates:** the site always loads the newest version when there is internet, so after you push a change, customers get it on their next visit. If you ever change `sw.js`, change `VERSION` in it too.
- Files involved: `manifest.json`, `sw.js` and `assets/icons/`.

## If you already ran schema.sql before (existing project)
Run `supabase/update-4.sql` in the SQL Editor. It is safe to run more than once, and it replaces the older migration_2.sql. The last row of the result is a checklist, and every number must be 1 or more. If the site says "Could not find the table public.slots", this update has not been run yet.

New projects only need `schema.sql` (it already includes the update).

## Product photos
The photo field takes a file path such as `assets/shorts.png`. Put your photos in the `assets` folder and type their path.

## Free plan reminders
- A free Supabase project pauses after about a week with no activity. Opening it in the Supabase dashboard wakes it up.
- Check supabase.com/pricing for the current limits.

## Safety notes
- The security rules live in `supabase/schema.sql` (Row Level Security). Members can only see their own orders and bookings. Only an owner can change products, order status or bookings.
- Do not share your database password or the `service_role` key.
