# NextExit architecture

Full diagram page (all four views): https://claude.ai/artifact/HraXmhuJWnEYy9hf2FyWPD
Live app: https://nextexit-beta.vercel.app
Server: https://nextexit-server.onrender.com (health check: /health)
Repos: github.com/jeremysrice/nextexit-app (this one) and github.com/jeremysrice/nextexit-server

## 1. System diagram
- Frontend: NextExit app (Expo) on Vercel. Keeps the login token on the device (localStorage on web, SecureStore on a phone).
- API: Express server on Render. Every /stops call carries "Authorization: Bearer <token>".
- Middleware on every request: morgan → requestTimer → cors (only my Vercel site) → express.json. Then it depends on the route:
  - Public routes (/signup, /login, /forgot-password, /reset-password, /api/nearby): their own rate limiter → route. /health has none.
  - /stops routes: requireAuth → requireStopOwner (PUT and DELETE only) → route. No rate limiter.
  - errorHandler runs last, after all routes, and sends only a generic message.
- Database: MongoDB Atlas (users + stops). Only the server talks to it.
- Outside services, called only by the server, keys kept on the server: Geoapify (nearby places, primary), Brevo (reset emails).
- Overpass (free, no key): two jobs. 1) The server asks it for exit numbers and caches them for 12 hours. If Overpass is busy, the stops still load, just without exit numbers (graceful fallback). 2) If my server doesn't answer, the app asks Overpass for stops directly as a backup.
- Directions: plain links to Google Maps, Waze or Apple Maps.
Decision: the app never calls a keyed service or the database directly, so every key, JWT_SECRET and the database password live only on the server.

## 2. Data model
- User: name String (required), email String (required, unique, lowercase), password String (bcrypt hash, 8+ typed), role String (user/admin, default user), resetTokenHash String, resetTokenExpires Date, createdAt/updatedAt Date.
- Stop: name String (required, max 200), type String (required: gas, fast_food, restaurant, restroom, rest_area, travel_center), address String (optional, max 200), latitude Number (required, -90 to 90), longitude Number (required, -180 to 180), note String (optional, max 200), owner ObjectId (ref User, required, set from the token), createdAt/updatedAt Date.
- One User owns many Stops (stop.owner = user._id). Every stop query is filtered by owner.
- Not stored on purpose: distance (worked out from latitude/longitude), nearby places (live from Geoapify), the token and distance setting (on the device).
Decision: stops get their own collection with a reference to the user's _id, and the owner comes from the token, never the request body.

## 3. API design
Public: GET /health · POST /signup · POST /login · POST /forgot-password · POST /reset-password · GET /api/nearby?lat=&lon=&miles=1-10
Protected (Bearer token, user-scoped): GET /stops · GET /stops/:id · POST /stops · PUT /stops/:id · DELETE /stops/:id
PUT and DELETE also pass requireStopOwner: someone else's stop gets a 403.
Decision: Nearby is public so drivers can browse without an account, but it is rate-limited because each call spends my free Geoapify credits. Saved stops are protected because they're personal.

## 4. Component tree
RootLayout (src/app/_layout.tsx) → Tabs → Nearby (index.tsx), Saved (saved.tsx), Settings (settings.tsx). Outside the tabs: login, signup, forgot-password, reset-password.
- Nearby: state = places list, loading/error/empty/ready, saving, Directions pop-up, logged in, 2-minute auto-refresh. Calls GET /api/nearby (plain fetch) and POST /stops (apiFetch).
- Saved: state = my stops, loading/error/empty, delete pop-up, note being edited. Calls GET, PUT, DELETE /stops (apiFetch).
- Settings: state = distance slider, logged in. No server calls.
- Shared helpers: src/lib/api.ts (apiFetch + token storage), src/api/nearbyPlaces.ts, src/constants.
Decision: every protected call goes through one helper, apiFetch, which attaches the token, so no screen can forget it.

---

## Revised December 17, 2026 (end of build week)

Security Review: SECURITY-REVIEW.md in this repo.

### How it gets online (deployment)

- App: Vercel watches the master branch of nextexit-app. When I push, it rebuilds and goes live in about 1–2 minutes. The server's address sits in the app's .env file. That file is committed on purpose, because it only holds a public address that ends up in every visitor's browser anyway.
- Server: Render (free plan) watches the master branch of nextexit-server. When I push, it rebuilds on its own. The secrets are typed into Render's settings page, never put in GitHub: MONGODB_URI, JWT_SECRET, CLIENT_URL, GEOAPIFY_KEY, BREVO_API_KEY, EMAIL_FROM. The free plan naps when nobody uses it, so the first load after a nap can take up to a minute.
- Database: MongoDB Atlas free cluster, database "nextexit." It allows any IP because Render's free plan has no fixed address, so the database password is the only lock. My automated tests use a separate test database.
- The trip in production: browser on the Vercel page → Render → Atlas, Geoapify, Brevo or Overpass (exit numbers) → back. If my server fails, the stop backup goes from the browser straight to Overpass, skipping Render. CORS only lets my Vercel site read my server's answers.

### What you send and what comes back

Public:
- GET /health. Send nothing. Get 200 { status: "ok" }.
- POST /signup. Send { name, email, password }. Get 201 { id, email, name }. Errors: 400 bad input, 409 email already used, 429 too many tries.
- POST /login. Send { email, password }. Get 200 { token, user: { id, email, name, role } }. Errors: 400 missing fields, 401 "Invalid email or password.", 429.
- POST /forgot-password. Send { email }. Get 200 with the same message whether the email has an account or not. Errors: 400, 429.
- POST /reset-password. Send { token, password }. Get 200 "Password updated. Please log in." Errors: 400 "This reset link is invalid or has expired.", 400 missing token or password, 400 password under 8 characters, 429.
- GET /api/nearby?lat=&lon=&miles=1-10. Send nothing. Get 200 and a list of stops: name, type, address, latitude, longitude, distanceKm, exit. Errors: 400 bad numbers, 429, 502 if Geoapify fails.

Protected (needs "Authorization: Bearer <token>" and only ever shows your own stops):
- GET /stops. Get 200 and a list of my stops. Errors: 400 bad type filter, 401.
- GET /stops/:id. Get 200 and that stop. Errors: 400 bad id, 401, 403 not mine, 404.
- POST /stops. Send { name, type, latitude, longitude }, plus address and note if I want. Get 201 and the new stop. The owner comes from my token. Errors: 400, 401.
- PUT /stops/:id. Send only the fields I'm changing. An empty note clears it. Get 200 and the updated stop. Errors: 400, 401, 403, 404.
- DELETE /stops/:id. Get 200 { message: "Stop deleted", stop }. Errors: 400, 401, 403, 404.

### More decisions, and why

1. GPS gets rounded to about 100 meters before it leaves the phone. The server's logs keep request addresses, so I only send as much location as the job needs.
2. Ahead-only runs on the phone. Direction comes from the last two GPS spots at least 0.1 mile apart, and stops behind you are hidden. The server still sends everything.
3. The app never switches modes on its own. The user tells the app what to do; the app doesn't lead you around.
4. At a dead end, "Show stops behind me" sits above "Increase distance interval." A sure stop behind beats a maybe ahead.
5. The distance setting lives on the device, not the account. Sharing a phone is rare, and one slider covers ahead and behind because the search is a circle.
6. Exit numbers are a nice-to-have. The stop list never waits more than 1.5 seconds for them.
7. Tokens last 1 hour, so a stolen one dies fast. Refresh tokens are on my future list so drivers don't get logged out mid-trip.
8. Password reset keeps only a scrambled copy of the code. The link dies after 1 hour or one use, and every email gets the same reply.
9. Signup sends you to Log in. Only login hands out a token.

### What changed from the plan, and why

From my Week 6 plan:
1. Nearby was going to call the free Overpass server straight from the app. Now it goes through my server to Geoapify, with Overpass as the backup. Why: the free Overpass servers were overloaded, and a classmate and I both got errors. Geoapify needs a key, so the call had to move to the server.
2. A fixed spot on I-95 became live GPS, with no fallback spot. Why: the app should work anywhere, and stops near the wrong place are worse than "Turn on location."
3. Separate stop-detail and edit-note screens became a Save button on the Nearby card and an edit box on the Saved card. Why: fewer screens for a driver.

From my Week 7 Day 1 design:
4. Ahead-only got added, with dead-end buttons. Why: "list the stops coming up" doesn't hold if it shows exits you already passed.
5. Tapping Saved while logged out now goes straight to Log in instead of showing a message. Why: that's how a protected page should act.
6. Login now sends back the first name, and it's kept on the device next to the token. Why: to show the name next to the page titles. First name only, so there's less to ask for and less to protect.
7. Removed multer, /api/hello and /api/time. Why: they weren't in my design.
