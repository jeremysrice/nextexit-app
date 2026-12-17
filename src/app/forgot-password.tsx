import { Link, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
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

function textField(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

export default function ForgotPasswordScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, []);

  async function handleSend() {
    if (loading) return;
    if (!email.trim()) {
      setError('Please enter your email.');
      return;
    }

    setError(null);
    setLoading(true);
    slowTimer.current = setTimeout(() => setSlow(true), 3000);

    try {
      const response = await fetch(`${API_URL}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await readJson(response);

      if (response.status === 200) {
        setDoneMessage(
          textField(data?.message) ?? 'Check your email for a link to reset your password.',
        );
        return;
      }
      if (response.status === 429) {
        setError('Too many attempts. Please wait a minute and try again.');
      } else {
        setError(textField(data?.error) ?? CANT_REACH);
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
            <ThemedText type="subtitle">Forgot password</ThemedText>

            {doneMessage ? (
              <ThemedText style={styles.success}>{doneMessage}</ThemedText>
            ) : (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  Enter your email and we&apos;ll send you a link to reset your password.
                </ThemedText>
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
                  onSubmitEditing={handleSend}
                />

                <Pressable
                  onPress={handleSend}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: loading }}
                  style={({ pressed }) => [
                    styles.button,
                    { backgroundColor: theme.text },
                    (pressed || loading) && styles.dimmed,
                  ]}>
                  <ThemedText style={{ color: theme.background }}>
                    {loading ? 'Sending…' : 'Send reset link'}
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
              </>
            )}

            <Link href="/login" replace>
              <ThemedText type="linkPrimary">Back to Log in</ThemedText>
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
  button: {
    borderRadius: Spacing.three,
    paddingVertical: 14,
    alignItems: 'center',
  },
  dimmed: { opacity: 0.6 },
  error: { color: '#E5484D' },
  success: { color: '#30A46C' },
});
