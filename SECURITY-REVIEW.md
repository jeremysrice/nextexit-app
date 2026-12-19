# NextExit Security Review

Thursday, December 17, 2026. Run against the live app (https://nextexit-beta.vercel.app) and the live server (https://nextexit-server.onrender.com). Server code: github.com/jeremysrice/nextexit-server

## What I checked

None failed. I checked each one in my real code and database:

1. No hardcoded secrets: git grep found only the password field name and fake test passwords.
2. .env is in .gitignore and was never committed.
3. Atlas shows bcrypt hashes, not passwords.
4. JWT_SECRET comes from env.
5. Tokens expire after 1 hour.
6. validateStop checks every POST and PUT.
7. requireAuth is on all five stops routes.
8. Owner comes from req.user.sub, so users only see their own stops.
9. CORS reads CLIENT_URL. No wildcard.
10. No stack traces or error details sent to users.
11. No console.log prints a password, token or request body.
12. npm audit on the server: 2 moderate, 0 critical.

The app repo no longer commits .env. The public server address now lives in src/constants/api.ts, and .env.example shows the variable name. It only holds the public server address, which ends up in every visitor's browser anyway. A git grep of the app repo found no secrets.

## What I tried to break

I ran these from the Chrome DevTools Console on the live app instead of Postman. Same requests, same answers. Test accounts only: Renata (victim) and Pat2 (attacker).

1. No token → status 401 on GET and POST, DB effect: none, no new stop.
2. Tampered token → status 401 "Token is invalid", DB effect: none, Sheetz still there.
3. Another user's data → status 403 on GET, PUT and DELETE, DB effect: none, Sheetz and its note unchanged.
4. Bad input → status 400 on POST (injection name) and PUT (201-character note), DB effect: none.
5. Oversized upload → skipped because NextExit has no uploads. I removed them Dec 11.
6. Broken JSON POST to /stops on the live server, 400 "Invalid request body", nothing saved.

## What I found and fixed

My program director found that broken JSON in a request body got a 500 "Something went wrong" instead of a 400. I fixed it the same day: middleware/errorHandler.js now sends 400 "Invalid request body" when express.json can't read the body, and a new test proves it.

## Remaining risk

1. Atlas allows any IP (0.0.0.0/0) because Render's free plan has no fixed address. The database password is the only lock.
2. On the web, the token sits in Local Storage, so any script on the page could read it. A real web app should use an httpOnly cookie.
3. The user's first name sits next to the token on the device. It's just a first name, no secret.
4. The server can't log a token out. A stolen token works until its 1 hour runs out.
5. npm audit shows 2 moderate warnings in minimatch, a package one of my tools brought in. None are critical, and I didn't force a fix that could break the server.
6. The Overpass backup for stops is free but shaky. If Geoapify and Overpass are both down, Nearby shows an error.
