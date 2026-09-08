/**
 * Settings · Account (Figma "Settings - Account" 5779:23413).
 * Email (read-only, Clerk-managed) + mobile, display language, location.
 *   GET/PUT /settings/account (GET falls back to empty so the form still renders)
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useUser } from '@clerk/clerk-expo';
import { useTheme } from '@shopify/restyle';
import { Box, Text, TextField, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useSettings, type AccountSettings } from '@/lib/settings';

export default function AccountSettingsScreen() {
  const theme = useTheme<Theme>();
  const { user } = useUser();
  const { getAccount, updateAccount } = useSettings();
  const clerkEmail = user?.primaryEmailAddress?.emailAddress ?? null;

  const [email, setEmail] = useState<string | null>(clerkEmail);
  const [mobile, setMobile] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [language, setLanguage] = useState('English');
  const [location, setLocation] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const a = await getAccount().catch(() => null as AccountSettings | null);
      if (a) {
        setEmail(a.email ?? clerkEmail);
        setMobile(a.mobile ?? '');
        setCountryCode(a.countryCode ?? '+91');
        setLanguage(a.displayLanguage ?? 'English');
        setLocation(a.location ?? '');
      }
    } finally {
      setLoading(false);
    }
  }, [getAccount, clerkEmail]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await updateAccount({ mobile: mobile.trim() || null, countryCode, displayLanguage: language, location: location.trim() || null });
      router.back();
    } catch (e: any) {
      setErr(e?.message ?? 'Could not save your account.');
      setSaving(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Account</Text>
          <Pressable onPress={save} disabled={saving} accessibilityRole="button" style={{ paddingRight: 8 }}>
            <Text variant="label" color={saving ? 'textSubtle' : 'accent'}>{saving ? 'Saving…' : 'Update'}</Text>
          </Pressable>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 16 }}>
            {/* Email — Clerk-managed, read-only */}
            <Box gap={2}>
              <Text variant="bodyStrong">Email Address</Text>
              <Box flexDirection="row" alignItems="center" gap={2} height={44} paddingHorizontal={3} borderWidth={1} borderColor="border" borderRadius={2} backgroundColor="surface">
                <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>{email ?? '—'}</Text>
                <Icon name="check" size="sm" color="success" />
              </Box>
              <Text variant="caption" color="textMuted">Manage your email from your sign-in provider.</Text>
            </Box>

            {/* Mobile */}
            <Box gap={2}>
              <Text variant="bodyStrong">Mobile No</Text>
              <Box flexDirection="row" gap={2}>
                <Box width={84}>
                  <TextField value={countryCode} onChangeText={setCountryCode} accessibilityLabel="Country code" keyboardType="phone-pad" />
                </Box>
                <Box flex={1}>
                  <TextField value={mobile} onChangeText={setMobile} placeholder="Mobile number" keyboardType="phone-pad" accessibilityLabel="Mobile number" />
                </Box>
              </Box>
            </Box>

            <TextField label="Display Language" value={language} onChangeText={setLanguage} accessibilityLabel="Display language" />
            <TextField label="Location" value={location} onChangeText={setLocation} placeholder="City, Country" accessibilityLabel="Location" />

            {err ? <Text variant="caption" color="dangerText">{err}</Text> : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
