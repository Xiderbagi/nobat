# Nobat

Online booking, a live queue and WhatsApp/SMS reminders for **clinics** and **beauty salons/barbers** in the Kurdistan Region.

Customers book from a link or a QR code, with no app to install. Staff run the day from a browser on a tablet, phone or computer.

## What it does

### Clinics
- **Patients** (Sorani Kurdish, Arabic, English) choose a doctor and take a queue number or a fixed time, for today or the next 7 days. They confirm with a 4-digit SMS code, then follow a live page: their number, who is in the room, how many people are ahead and the expected wait.
- **Messages to patients:** booking confirmed, a reminder the evening before, "2 patients before you, come now", "it's your turn", and a follow-up reminder when the doctor sets one.
- **Reception:** today's queue per doctor, one button to call the next patient (it sends the messages automatically), arrived/no-show, walk-ins.
- **Patient files:** visit history, year of birth, allergies, notes per visit and the next follow-up date. **Visit notes and allergies are only shown to the owner and doctors**, not to reception.

### Salons and barbers
- **Customers** choose services (price and minutes add up), a staff member or "anyone free", a day and a start time. Visits never overlap, and each one must end before closing time.
- The owner sets **which services each staff member does**, so "anyone free" never gives a hair color to the nail technician.
- **Messages:** booking confirmed, a reminder the evening before, and a **"book again"** message some weeks after a visit (set per service, for example 6 weeks after a haircut). It isn't sent if the customer has already booked again.
- **Front desk:** all of today's bookings across staff, with arrived, start, done and no-show. It can also add bookings that came in by phone, Instagram or walk-in.

### For both
- **Staff screens in Kurdish, Arabic or English.** Each person picks their language at the top of the screen.
- **A printable QR poster** (A4/A5) in three languages, for the waiting room, reception and the door. Find it under **Today → QR poster**.
- **Roles:** owner (everything, including settings), reception, and doctor/staff member.
- **Messages log:** every message sent, with its status.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
npm run seed                      # demo clinic: demo@nobat.app / demo12345
npm run seed -- --kind salon --name "Demo Salon" --email salon@nobat.app --password demo12345
npm start                         # open http://localhost:3000/login
```

- Patients book at `http://localhost:3000/c/demo-clinic`, and salon customers at `http://localhost:3000/c/demo-salon`.
- `npm test` runs the automated tests.

Until WhatsApp or SMS is set up, nothing is actually sent. Messages are printed in the terminal and listed under **Messages**. In this test mode, the booking page also shows the SMS code on screen.

## Search, map, featured clinics and reviews

- **The home page is a search** for patients: by category (dentist, children's doctor, men's barber, women's salon and more), by words in Kurdish, Arabic or English, or **near me** (uses the phone's location). Results show as a list or on a map.
- **Clinic owners** set their location and what they offer under **Settings → Nobat search** (doctors get a category; salons tick what they offer). They can also hide the clinic from search.
- **Featured clinics** show first, marked "Featured". You switch it on per clinic in the admin screen with a "featured until" date, and charge for it.
- **Reviews:** after a finished visit, the patient's booking page asks them to rate four points (for clinics: waiting time, cleanliness, the doctor, value for money) and leave a comment. Only real visits can be reviewed, once each. Clinics see their reviews under **Reviews**; you can hide abusive ones in the admin screen.
- **Map tiles** come from OpenStreetMap, which is fine for a small start. When traffic grows, switch to a paid map tile provider (change the address in `public/search.js` and in the security policy in `src/server.js`).

## The opening page, and the clinic and beauty pages

- The opening page (`/`) shows only three big tall pictures, each with its name in bold on it: **Clinics and doctors**, **Salons and barbers**, **Spa and wellness**. Under them: **Cancellation policy** and **Support desk**.
- `/clinics` is the clinic page (fresh teal) with search, map and clinic categories.
- `/beauty` is the calm page (cream, sage and clay) for salons, barbers and spa, with Barbers / Spa and wellness / Women's salons picture cards. `/spa` opens it with spa already chosen. Every salon's own booking page uses the same calm look.
- **Photos:** until you add real photos, the pages show drawings. Go to **Admin → Website photos** to upload your own (free photos from unsplash.com or pexels.com work well).
- **Clinic and salon photos:** each business adds a cover photo, a gallery (up to 12) and an "About" text in **Settings**.
- Photos are saved in an `uploads` folder next to the database (`/data/uploads` on Render). Include it when you copy backups somewhere else.

## Promote on social media

- **Staff → Promote:** the clinic's booking link with **Copy link**, share buttons (Facebook, Telegram, X, and on phones the phone's own share menu for Instagram, TikTok and more), and ready-made pictures to post: a square **post** and a tall **story**, in Kurdish, Arabic or English, navy or light, with the clinic's name, what it offers, "Book online" and a QR code. **Download** saves the picture; a ready caption can be copied too.
- Links to a clinic's page show its name, a short line and its cover photo when posted on Facebook, Instagram, Telegram and others.
- Paid ads are made and paid for in Facebook or Instagram (Meta) with "Boost post"; the Promote screen explains the steps.

## Launching one at a time

- **Admin → Clinics**, the **Launch** box at the top. Clinics and doctors are always live. **Salons and barbers** and **Spa and wellness** each have their own switch.
- While one is off, its picture on the home page is grey with **Coming soon** and cannot be opened, and its businesses and categories are left out of search. Businesses can still be set up and tested.
- With only spa launched, the salons page becomes a spa page (spa wording, spa results only). Switching one never changes the other.

## Payments and refunds

- On **Check-in** and on each visit in a patient's file, **Payment** opens a small panel: record what the patient paid (amount and how: cash, FIB, FastPay, Zain Cash, card, bank transfer) and **Refund** all or part of it, with a reason.
- Nobat does not move money itself: staff give the money back by hand, then record it. A refund can never be more than was paid; the patient gets a text message, and their booking link shows the refund.
- Owners and reception can record payments and refunds; doctors can see them.

## Check-in and team chat

- **Staff → Check-in:** today's patients for every doctor, still-to-come first, with one big **Check in** button each and a search by name or phone. Checking someone in records the time.
- **Doctor alert:** the doctor who has that patient gets a green pop-up with a sound ("Aram has arrived and checked in"), on any staff screen they have open. **Turn on alerts** (shown to doctors) also lets the computer show it as a system notification. Doctors need their own login (Settings → Staff accounts → role Doctor, linked to their name).
- **Staff → Team chat:** one group chat per clinic for doctors, reception and the owner. The tab shows a red count of unread messages.

## Opening hours, time off and visit length

- **Staff → Hours:** the owner sets the clinic's opening hours (one or two times a day, for example morning and evening). Patients can only book inside them, and they show on the clinic's page.
- **Block time off:** any staff member can block whole days (holidays, leave) or a few hours (a break or meeting), for the whole clinic or one doctor. Nobody can book that time online. If people already booked in that time, the screen lists them with their phone numbers so staff can call them. Doctors can only block their own time.
- **Visit types and prices:** in **Settings → Visit types and prices**, a clinic adds each kind of visit it offers: its name (for example "Teeth cleaning"), what it is for, how long it takes and its price, for all doctors or one. Patients choose one when they book; the free times then fit exactly that length and never overlap another visit. Reception and the patient's booking link show which visit it is.
- **Visit length:** in **Settings**, choosing a doctor's specialty fills in the usual visit length (for example 30 minutes for a dentist, 15 for a general doctor). The clinic can change it. Salons and spas set the length per service.

## Cancelling, lateness and no-shows

- **Customers** see the rules in plain words before they book and on their booking link. They can cancel online until **24 hours** before the visit; after that the page shows a **Call us** button with the clinic's phone number (add it in Settings).
- **Late arrivals:** the clinic holds the time for **15 minutes**. The Today screen shows a **Late** badge after that, so reception can decide to give the time to someone else.
- **No-shows:** when reception taps **No-show**, the customer gets a polite message saying how many more misses are allowed. After **3** no-shows, online booking stops for that number at that clinic (they can still book by phone). The Today screen shows **Missed 2×** and **Online booking stopped** badges.
- On a customer's file, staff can tap **Stop online booking**, **Allow online booking again** or **Forgive missed visits**.
- Each clinic can change the numbers in **Settings → Cancelling, lateness and no-shows** (or stop never), and add its own note.
- **Admin → No-shows** lists people who missed 2 or more visits anywhere in the last 6 months. You can **ban a number from online booking everywhere on Nobat**, and lift the ban.
- **Support desk** (`/support`): customers and clinics send you a message; you see it under **Admin → Support** (with a red count of open ones), call them back and mark it done.

## Your admin screen

**Your admin login (easiest way):** on Render, open your service → **Environment** → add **ADMIN_EMAIL** (your email) and **ADMIN_PASSWORD** (at least 8 characters) → **Save**. Render restarts the site; after about 3 minutes, go to `/admin` and sign in. Forgot the password? Change **ADMIN_PASSWORD** there and save again.


Add clinics, see how each is doing, record payments, reset passwords and switch clinics off and on, all at `your-address/admin`.

Create your admin account once (in the Render Shell, or on your computer):

```bash
npm run create-admin -- --name "Your Name" --email you@example.com --password "a-long-password"
```

Run the same command again to change your admin password. Clinic staff can't open the admin screen.

When a clinic is **switched off**, its staff can't sign in, patients see "online booking is not available right now", and no messages are sent. Nothing is deleted, and switching it back on (or recording a payment) restores everything.

## Add a clinic from the command line (optional)

```bash
npm run seed -- --name "Shifa Clinic" --city Erbil --owner "Dr. Hemin" --email owner@shifa.iq --password "a-long-password" --lang ckb --no-demo-doctor
npm run seed -- --kind salon --name "Lana Beauty" --city Erbil --owner "Lana" --email lana@example.com --password "a-long-password" --lang ckb --no-demo-doctor
```

Forgot a password? `npm run set-password -- --email owner@shifa.iq --password "a-new-password"`

The owner signs in and, under **Settings**, adds the doctors or staff, their working hours (and, for salons, the services), plus accounts for reception and doctors. `--lang` sets the owner's screen language: `ckb` (Kurdish), `ar` (Arabic) or `en` (English).

## Put it online (step by step, with Render)

Render is a hosting service that runs the app for you. The basic plan with a disk costs about $7–10 a month.

1. Create an account at [render.com](https://render.com) and connect your GitHub account.
2. Click **New → Blueprint** and choose this repository. Render reads `render.yaml` and sets everything up, including a 1 GB disk for the data, in the Frankfurt region (closest to Iraq).
3. When it asks for **BASE_URL**, enter the address Render gives you, for example `https://nobat.onrender.com`. Use your own domain later if you buy one.
4. Click **Apply** and wait for the first deploy, about 5 minutes.
5. Open the service, go to **Shell**, and create your first clinic with `npm run seed -- ...` as shown above.
6. Open `https://<your-address>/login` and sign in.

**Backups:** in the Render Shell, or with a Render Cron Job, run `npm run backup` every day. It saves a copy to `/data/backups` and keeps the last 14. Copy backups somewhere else too, once a week.

**Other hosts:** the `Dockerfile` works on any Docker host (Fly.io, Railway, DigitalOcean, or your own server). Mount a persistent disk at `/data` and set the variables below.

| Variable | What it is |
| --- | --- |
| `NODE_ENV` | `production`. Hides the test SMS code |
| `BASE_URL` | The public address, for example `https://nobat.app`. Used in links inside messages and on posters |
| `PORT` | Port to listen on (default 3000) |
| `DB_FILE` | The database file (default `data/nobat.db`, `/data/nobat.db` in Docker) |
| `BACKUP_DIR` | Where `npm run backup` saves copies (default: next to the database) |

## Turn on WhatsApp and SMS

**WhatsApp** (WhatsApp Business Platform, through Meta):
1. Create a Meta Business account and get it verified. This takes 1–3 weeks, so start early.
2. Add a WhatsApp phone number and create one message template with a single body variable, `{{1}}`. Wait for Meta to approve it.
3. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE` (the template name) and `WHATSAPP_TEMPLATE_LANG` (for example `en`).

**SMS** (needed for the login codes):
1. Sign up with an SMS provider that delivers to Iraqi networks (Asiacell, Korek, Zain).
2. Set `SMS_URL`, `SMS_TOKEN` and `SMS_SENDER`. If your provider's API looks different, change `sendSms` in `src/notify.js` (about 10 lines).

Meta and SMS providers charge per message, so check their prices before launch.

## How the code is organised

| Path | What's in it |
| --- | --- |
| `src/server.js` | Web server, pages, API routes, scheduled messages (reminders, follow-ups, "book again") |
| `src/queue.js` | Booking rules: clinic queues and time slots, salon services and overlap checks |
| `src/notify.js` | Sends WhatsApp/SMS and records every message |
| `src/i18n.js` | Patient/customer text in Kurdish, Arabic and English |
| `src/staff-i18n.js` | Staff screen text in Kurdish, Arabic and English |
| `src/db.js` | Database tables (SQLite, built into Node.js) and upgrades between versions |
| `src/auth.js` | Staff sign-in and sessions |
| `src/views.js` | HTML for each page, including the QR poster |
| `public/` | Browser scripts and styles |
| `scripts/seed.js` | Creates a clinic or salon and its owner account |
| `scripts/backup.js` | Daily database backup |
| `test/` | Automated tests |
| `docs/screens/` | Screenshots of every screen |

## Before real customers use it

- [ ] Have a native speaker check all Kurdish (Sorani) and Arabic text in `src/i18n.js` and `src/staff-i18n.js`, and add Badini if needed
- [ ] Test the full flow with 2–3 friendly clinics and salons for a few weeks
- [ ] Have a lawyer write a privacy policy (patient files hold medical information) and terms for businesses
- [ ] Set up daily backups and a simple uptime check on `/healthz`
