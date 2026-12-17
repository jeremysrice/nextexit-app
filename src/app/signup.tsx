import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HighwayBackground } from '@/components/highway-background';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { API_URL } from '@/constants/api';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const CANT_REACH = "Can't reach the server. Check your connection or try again in a minute.";
const WAKING_UP = 'Waking up the server… this can take up to a minute.';
const MIN_PASSWORD = 8;
// See-through gray for the Back to Nearby button: same as the Nearby log-in panel (LOGIN_PANEL).
const LOGIN_PANEL = 'rgba(128, 128, 128, 0.4)';

type ServerBody = { error?: unknown; message?: unknown } | null;

async function readJson(response: Response): Promise<ServerBody> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function serverError(data: ServerBody): string | null {
  const message = data?.error ?? data?.message;
  return typeof message === 'string' && message ? message : null;
}

export default function SignupScreen() {
  const theme = useTheme();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, []);

  async function handleSignup() {
    if (loading) return;
    if (!name.trim() || !email.trim()) {
      setError('Please enter your name and email.');
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }

    setError(null);
    setLoading(true);
    slowTimer.current = setTimeout(() => setSlow(true), 3000);

    try {
      const response = await fetch(`${API_URL}/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      });

      if (response.status === 201) {
        router.replace({
          pathname: '/login',
          params: from === 'saved' ? { created: '1', from: 'saved' } : { created: '1' },
        });
        return;
      }
      if (response.status === 409) {
        setError('An account with that email already exists.');
      } else {
        setError(serverError(await readJson(response)) ?? CANT_REACH);
      }
    } catch {
      setError(CANT_REACH);
    } finally {
      if (slowTimer.current) clearTimeout(slowTimer.current);
      slowTimer.current = null;
      setSlow(false);
      setLoading(false);
    }
  }

  const inputStyle = [
    styles.input,
    {
      color: theme.text,
      backgroundColor: theme.backgroundElement,
      borderColor: theme.backgroundSelected,
    },
  ];

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <HighwayBackground />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ThemedView style={styles.topBar}>
          <Pressable
            onPress={() => router.replace('/')}
            accessibilityRole="button"
            accessibilityLabel="Back to Nearby"
            style={({ pressed }) => [
              styles.backButton,
              { backgroundColor: LOGIN_PANEL, borderColor: theme.backgroundSelected },
              pressed && styles.dimmed,
            ]}>
            <ThemedText style={styles.backText}>← Back to Nearby</ThemedText>
          </Pressable>
        </ThemedView>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <ThemedView style={styles.form}>
            <ThemedText type="subtitle">Sign up</ThemedText>

            <TextInput
              style={inputStyle}
              placeholder="Name"
              placeholderTextColor={theme.textSecondary}
              value={name}
              onChangeText={setName}
              autoComplete="name"
              textContentType="name"
              editable={!loading}
            />
            <TextInput
              style={inputStyle}
              placeholder="Email"
              placeholderTextColor={theme.textSecondary}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              editable={!loading}
            />
            <View style={styles.passwordRow}>
              <TextInput
                style={[inputStyle, styles.passwordInput]}
                placeholder="Password (at least 8 characters)"
                placeholderTextColor={theme.textSecondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!loading}
                onSubmitEditing={handleSignup}
              />
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                style={({ pressed }) => [
                  styles.button,
                  styles.toggle,
                  { backgroundColor: theme.text },
                  pressed && styles.dimmed,
                ]}>
                <ThemedText style={{ color: theme.background }}>
                  {showPassword ? 'Hide' : 'Show'}
                </ThemedText>
              </Pressable>
            </View>

            <Pressable
              onPress={handleSignup}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading }}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: theme.text },
                (pressed || loading) && styles.dimmed,
              ]}>
              <ThemedText style={{ color: theme.background }}>
                {loading ? 'Signing up…' : 'Sign up'}
              </ThemedText>
            </Pressable>

            {slow && (
              <ThemedText type="small" themeColor="textSecondary">
                {WAKING_UP}
              </ThemedText>
            )}
            {error && (
              <ThemedText type="small" style={styles.error}>
                {error}
              </ThemedText>
            )}

            <Link href="/login" replace>
              <ThemedText type="linkPrimary">Already have an account? Log in</ThemedText>
            </Link>
          </ThemedView>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    backgroundColor: 'transparent',
  },
  // Big, easy-to-tap target so a driver can leave the sign-up screen fast.
  backButton: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.four,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backText: { fontSize: 18, fontWeight: '600' },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
  },
  form: { width: '100%', maxWidth: 400, gap: Spacing.three, backgroundColor: 'transparent' },
  input: {
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    fontSize: 16,
  },
  passwordRow: { flexDirection: 'row', gap: Spacing.two },
  passwordInput: { flex: 1 },
  toggle: { paddingHorizontal: Spacing.three, minWidth: 72, justifyContent: 'center' },
  button: {
    borderRadius: Spacing.three,
    paddingVertical: 14,
    alignItems: 'center',
  },
  dimmed: { opacity: 0.6 },
  error: { color: '#E5484D' },
  success: { color: '#30A46C' },
});
