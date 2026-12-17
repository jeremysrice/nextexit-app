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

type ServerBody = { error?: unknown } | null;

async function readJson(response: Response): Promise<ServerBody> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function serverError(data: ServerBody): string | null {
  const message = data?.error;
  return typeof message === 'string' && message ? message : null;
}

export default function ResetPasswordScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForgotLink, setShowForgotLink] = useState(false);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, []);

  async function handleSave() {
    if (loading || !token) return;
    setShowForgotLink(false);
    if (!password || !confirm) {
      setError('Please fill in both password boxes.');
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }

    setError(null);
    setLoading(true);
    slowTimer.current = setTimeout(() => setSlow(true), 3000);

    try {
      const response = await fetch(`${API_URL}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      if (response.status === 200) {
        router.replace('/login?reset=1');
        return;
      }
      const data = await readJson(response);
      if (response.status === 400) {
        setError(serverError(data) ?? 'This reset link is invalid or has expired.');
        setShowForgotLink(true);
      } else if (response.status === 429) {
        setError('Too many attempts. Please wait a minute and try again.');
      } else {
        setError(serverError(data) ?? CANT_REACH);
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

  const forgotLink = (
    <Link href="/forgot-password" replace>
      <ThemedText type="linkPrimary">Ask for a new reset link</ThemedText>
    </Link>
  );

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
            <ThemedText type="subtitle">Reset password</ThemedText>

            {!token ? (
              <>
                <ThemedText style={styles.error}>
                  This reset link is missing its code. Ask for a new one.
                </ThemedText>
                {forgotLink}
              </>
            ) : (
              <>
                <View style={styles.passwordRow}>
                  <TextInput
                    style={[inputStyle, styles.passwordInput]}
                    placeholder="New password (at least 8 characters)"
                    placeholderTextColor={theme.textSecondary}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    textContentType="newPassword"
                    editable={!loading}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide new password' : 'Show new password'}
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
                <View style={styles.passwordRow}>
                  <TextInput
                    style={[inputStyle, styles.passwordInput]}
                    placeholder="Confirm new password"
                    placeholderTextColor={theme.textSecondary}
                    value={confirm}
                    onChangeText={setConfirm}
                    secureTextEntry={!showConfirm}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    textContentType="newPassword"
                    editable={!loading}
                    onSubmitEditing={handleSave}
                  />
                  <Pressable
                    onPress={() => setShowConfirm((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    style={({ pressed }) => [
                      styles.button,
                      styles.toggle,
                      { backgroundColor: theme.text },
                      pressed && styles.dimmed,
                    ]}>
                    <ThemedText style={{ color: theme.background }}>
                      {showConfirm ? 'Hide' : 'Show'}
                    </ThemedText>
                  </Pressable>
                </View>

                <Pressable
                  onPress={handleSave}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: loading }}
                  style={({ pressed }) => [
                    styles.button,
                    { backgroundColor: theme.text },
                    (pressed || loading) && styles.dimmed,
                  ]}>
                  <ThemedText style={{ color: theme.background }}>
                    {loading ? 'Sending…' : 'Save new password'}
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
                {showForgotLink && forgotLink}
              </>
            )}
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
  // Big, easy-to-tap target so a driver can leave this screen fast.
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
});
