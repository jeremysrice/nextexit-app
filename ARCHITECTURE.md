# NextExit architecture

Full diagram page (all four views): https://claude.ai/artifact/HraXmhuJWnEYy9hf2FyWPD
Live app: https://nextexit-beta.vercel.app
Server: https://nextexit-server.onrender.com (health check: /health)
Repos: github.com/jeremysrice/nextexit-app (this one) and github.com/jeremysrice/nextexit-server

## 1. System diagram
- Frontend: NextExit app (Expo) on Vercel. Keeps the login token on the device (localStorage on web, SecureStore on a phone).
- API: Express server on Render. Every /stops call carries "Authorization: Bearer <token>".
- Middleware in front of the routes: morgan → cors (only my Vercel site) → express.json → rate limiters → requireAuth → requireStopOwner → route.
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
