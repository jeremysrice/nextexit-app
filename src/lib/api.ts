import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { API_URL } from '@/constants/api';

const TOKEN_KEY = 'token';
// The logged-in user's first name, for the web top bar. Saved next to the token, removed with it.
const FIRST_NAME_KEY = 'firstName';

// Lets the web top bar update as soon as someone logs in or out.
const authListeners = new Set<() => void>();

export function onAuthChange(listener: () => void): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

function notifyAuthChange() {
  authListeners.forEach((listener) => listener());
}

export async function getToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return localStorage.getItem(TOKEN_KEY);
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getFirstName(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return localStorage.getItem(FIRST_NAME_KEY);
  }
  return SecureStore.getItemAsync(FIRST_NAME_KEY);
}

/** Saves the first name from the login response; an empty name removes it. */
export async function setFirstName(firstName: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (firstName) localStorage.setItem(FIRST_NAME_KEY, firstName);
    else localStorage.removeItem(FIRST_NAME_KEY);
  } else if (firstName) {
    await SecureStore.setItemAsync(FIRST_NAME_KEY, firstName);
  } else {
    await SecureStore.deleteItemAsync(FIRST_NAME_KEY);
  }
  notifyAuthChange();
}

// Logging out (or a 401) removes the first name along with the token.
export async function removeToken(): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(FIRST_NAME_KEY);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(FIRST_NAME_KEY);
  }
  notifyAuthChange();
}

// For signed-in requests. Login and signup call fetch directly.
// On a 401 the stored token is removed and the response is still returned,
// so the calling screen decides what to do (for example, go to login).
export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  if (!API_URL) {
    throw new Error('EXPO_PUBLIC_API_URL is not set');
  }

  const headers = new Headers(options.headers);

  const token = await getToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (options.body != null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (response.status === 401) {
    await removeToken();
  }

  return response;
}
