/**
 * Create company — name + basics (tagline, description, industry, size, type, website, locations).
 *   POST /companies → { id }, then opens the new company page.
 * Mirrors createCompanySchema bounds (name ≤100, tagline ≤160, description ≤100).
 */
import React, { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, IconButton, Tag, TextField, TextArea } from '@hatch/ui';
import {
  useCompany,
  COMPANY_SIZES,
  COMPANY_TYPES,
  SIZE_LABELS,
  TYPE_LABELS,
  type CompanySize,
  type CompanyType,
  type CreateCompanyBody,
} from '@/lib/company';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border" gap={3}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </Box>
  );
}

export default function NewCompanyScreen() {
  const { create } = useCompany();
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [industryDraft, setIndustryDraft] = useState('');
  const [industryTags, setIndustryTags] = useState<string[]>([]);
  const [locationDraft, setLocationDraft] = useState('');
  const [locations, setLocations] = useState<string[]>([]);
  const [size, setSize] = useState<CompanySize | null>(null);
  const [type, setType] = useState<CompanyType | null>(null);
  const [saving, setSaving] = useState(false);

  const addIndustry = () => {
    const t = industryDraft.trim();
    if (t && !industryTags.includes(t) && industryTags.length < 10) setIndustryTags((x) => [...x, t]);
    setIndustryDraft('');
  };
  const addLocation = () => {
    const t = locationDraft.trim();
    if (t && !locations.includes(t) && locations.length < 10) setLocations((x) => [...x, t]);
    setLocationDraft('');
  };

  const canSubmit = name.trim().length > 0 && !saving;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    const body: CreateCompanyBody = {
      name: name.trim(),
      tagline: tagline.trim() || undefined,
      description: description.trim() || undefined,
      industryTags: industryTags.length ? industryTags : undefined,
      locations: locations.length ? locations : undefined,
      size: size ?? undefined,
      companyType: type ?? undefined,
      websiteUrl: website.trim() || undefined,
    };
    try {
      const res = await create(body);
      router.replace({ pathname: '/company/[id]', params: { id: res.id } });
    } catch (e: any) {
      Alert.alert('Could not create company', e?.message ?? 'Please check the details and try again.');
      setSaving(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Cancel" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">New company</Text>
          <Box paddingRight={2}>
            <Button variant="solid" color="accent" size={2} disabled={!canSubmit} onPress={submit}>{saving ? 'Creating…' : 'Create'}</Button>
          </Box>
        </Box>

        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Card title="Basics">
            <TextField label="Company name" placeholder="e.g. Hatch" value={name} onChangeText={setName} maxLength={100} accessibilityLabel="Company name" />
            <TextField label="Tagline" placeholder="A short line about the company" value={tagline} onChangeText={setTagline} maxLength={160} accessibilityLabel="Tagline" />
            <TextArea label="Description" placeholder="What does the company do?" value={description} onChangeText={setDescription} maxLength={100} accessibilityLabel="Description" />
            <TextField label="Website" placeholder="https://…" value={website} onChangeText={setWebsite} autoCapitalize="none" keyboardType="url" accessibilityLabel="Website" />
          </Card>

          <Card title="Industry">
            {industryTags.length > 0 ? (
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {industryTags.map((t) => (
                  <Tag key={t} size="md" selected onPress={() => setIndustryTags((x) => x.filter((i) => i !== t))}>{`${t}  ✕`}</Tag>
                ))}
              </Box>
            ) : null}
            <Box flexDirection="row" alignItems="flex-end" gap={2}>
              <Box flex={1}><TextField label="Add industry" placeholder="e.g. Fintech" value={industryDraft} onChangeText={setIndustryDraft} maxLength={60} onSubmitEditing={addIndustry} accessibilityLabel="Add industry" /></Box>
              <IconButton name="plus" accessibilityLabel="Add industry" variant="solid" color="accent" size={2} disabled={!industryDraft.trim()} onPress={addIndustry} />
            </Box>
          </Card>

          <Card title="Size">
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {COMPANY_SIZES.map((s) => <Tag key={s} size="sm" selected={size === s} onPress={() => setSize((x) => (x === s ? null : s))}>{SIZE_LABELS[s]}</Tag>)}
            </Box>
          </Card>

          <Card title="Type">
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {COMPANY_TYPES.map((t) => <Tag key={t} size="sm" selected={type === t} onPress={() => setType((x) => (x === t ? null : t))}>{TYPE_LABELS[t]}</Tag>)}
            </Box>
          </Card>

          <Card title="Locations">
            {locations.length > 0 ? (
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {locations.map((t) => (
                  <Tag key={t} size="md" selected onPress={() => setLocations((x) => x.filter((i) => i !== t))}>{`${t}  ✕`}</Tag>
                ))}
              </Box>
            ) : null}
            <Box flexDirection="row" alignItems="flex-end" gap={2}>
              <Box flex={1}><TextField label="Add location" placeholder="e.g. Bengaluru, India" value={locationDraft} onChangeText={setLocationDraft} maxLength={120} onSubmitEditing={addLocation} accessibilityLabel="Add location" /></Box>
              <IconButton name="plus" accessibilityLabel="Add location" variant="solid" color="accent" size={2} disabled={!locationDraft.trim()} onPress={addLocation} />
            </Box>
          </Card>

          <Box height={40} />
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
