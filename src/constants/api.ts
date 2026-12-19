// Expo bakes this value into the app when it builds. It must be written
// exactly as process.env.EXPO_PUBLIC_API_URL: bracket access or destructuring won't work.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://nextexit-server.onrender.com';
