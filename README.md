# NextExit

## What it is

NextExit is a phone app that shows what's at the next exits before you get there: gas, restrooms, fast food, or a sit-down restaurant. It uses your location to list the stops coming up, how far away each one is, and gives one-tap directions, and you can save the good ones with a note.

## Live links

- App: https://nextexit-beta.vercel.app
- Server: https://nextexit-server.onrender.com (free plan, the first load can take up to a minute)

## How the two repos fit

This repo is the Expo (React Native) app, deployed on Vercel. The server is [github.com/jeremysrice/nextexit-server](https://github.com/jeremysrice/nextexit-server), an Express server on Render that handles login, saved stops and the Nearby lookup, and talks to MongoDB Atlas. The app never holds a key; it only knows the server's public address.

## Docs

- [ARCHITECTURE.md](ARCHITECTURE.md)
- [SECURITY-REVIEW.md](SECURITY-REVIEW.md)
- [FUTURE.md](FUTURE.md)

## Run it locally

```bash
npm install
npx expo start --web
```
