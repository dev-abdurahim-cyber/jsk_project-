JasKar Supply - folder structure (keep it exactly like this)
index.html        page structure (HTML)
css/style.css     all styling (CSS)
js/config.js      YOUR settings: Supabase, WhatsApp, payment info, 1v1 times
js/i18n.js       all page words in English, French and Kinyarwanda
js/api.js         all talking to Supabase
js/main.js        page logic: login, bag, orders, booking, owner panel
js/vendor/        the Supabase browser library
supabase/schema.sql  full database setup for a NEW project (run once in Supabase)
supabase/update-4.sql  update for projects that already ran an older schema (safe to run more than once)
supabase/update-4.sql  update for projects that already ran an older schema (safe to run more than once)
SETUP.md          step-by-step setup guide - START HERE
products.json     product names and prices in RWF
assets/           logo-white.png, hero.jpg, shorts.png
Hero slideshow: three photos in assets/slide-1.jpg, slide-2.jpg, slide-3.jpg.
How long each photo stays (milliseconds) is the data-ms value on each slide in index.html.
The JK pants photo (slide 3) stays longest (8500). Top-bar messages are in the AN list in js/main.js.
Light and dark mode: the moon/sun button in the header. Light is the default. Colours are the variables at the top of css/style.css.
App (PWA): manifest.json, sw.js and assets/icons/ make the site installable on phones. See SETUP.md.
