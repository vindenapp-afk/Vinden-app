/**
 * New Community — create a community. Figma "+ New Community" (4843:12539 / 4866:9092).
 * Name (+counter), category tags, community icon (image picker — preview only), description,
 * type & visibility, guidelines, and settings (enable events / discussions + who-can toggles).
 * Create → POST /communities (real). The picked cover/icon upload direct-to-S3 first
 * (kinds `community_cover` / `community_icon`); their media ids go on the create body.
 */
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Box, Text, Button, Icon, Tag, TextField, TextArea, Checkbox } from '@hatch/ui';
import { useCommunities, type CreateCommunityBody } from '@/lib/communities';
import { useMediaUpload } from '@/lib/media';

const CATEGORIES = ['Startups', 'Design', 'Tech', 'Career', 'Social', 'Art', 'Finance', 'Health'];
const TYPES = ['Public', 'Private', 'Secret'];
const VISIBILITY = ['Listed', 'Unlisted'];
const WHO = ['All members', 'Moderators', 'Admins'];

function TagRow<T extends string>({
  options,
  selected,
  onToggle,
}: {
  options: readonly T[];
  selected: (v: T) => boolean;
  onToggle: (v: T) => void;
}) {
  return (
    <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
      {options.map((o) => (
        <Tag key={o} size="md" selected={selected(o)} onPress={() => onToggle(o)}>{o}</Tag>
      ))}
    </Box>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <Box gap={3} paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border">
      {title ? <Text variant="bodyStrong">{title}</Text> : null}
      {children}
    </Box>
  );
}

export default function NewCommunityScreen() {
  const { create: createCommunity } = useCommunities();
  const { uploadPostImage } = useMediaUpload();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [guidelines, setGuidelines] = useState('');
  const [iconUri, setIconUri] = useState<string | null>(null);
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [type, setType] = useState('Public');
  const [visibility, setVisibility] = useState('Listed');
  const [eventsEnabled, setEventsEnabled] = useState(true);
  const [whoCreate, setWhoCreate] = useState('Moderators');
  const [discussionsEnabled, setDiscussionsEnabled] = useState(true);
  const [whoParticipate, setWhoParticipate] = useState('All members');
  const [creating, setCreating] = useState(false);

  const canCreate = name.trim().length > 0 && !creating;

  // Square crop for the circular icon, 16:6-ish for the cover strip.
  const pick = async (what: 'icon' | 'cover') => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', `Allow photo access to set a community ${what}.`);
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      allowsEditing: true,
      aspect: what === 'icon' ? [1, 1] : [16, 6],
    });
    if (res.canceled) return;
    if (what === 'icon') setIconUri(res.assets[0].uri);
    else setCoverUri(res.assets[0].uri);
  };
  const pickIcon = () => pick('icon');
  const pickCover = () => pick('cover');

  // The API's featureAccess enum is everyone|admins — "Moderators" maps to admins.
  const access = (who: string): 'everyone' | 'admins' => (who === 'All members' ? 'everyone' : 'admins');

  const create = async () => {
    if (!canCreate) return;
    setCreating(true);
    try {
      // Upload the picked icon/cover first — POST /communities takes media ids,
      // so the assets must exist and be `ready` before the community is created.
      const [profileMediaId, coverMediaId] = await Promise.all([
        iconUri ? uploadPostImage({ uri: iconUri }, 'community_icon') : Promise.resolve(undefined),
        coverUri ? uploadPostImage({ uri: coverUri }, 'community_cover') : Promise.resolve(undefined),
      ]);
      const body: CreateCommunityBody = {
        ...(profileMediaId ? { profileMediaId } : {}),
        ...(coverMediaId ? { coverMediaId } : {}),
        name: name.trim(),
        description: description.trim() || undefined,
        category: categories[0],
        visibility: type === 'Public' ? 'public' : 'private',
        postingAccess: 'everyone',
        tags: categories.length ? categories.slice(0, 10) : undefined,
        guidelines: guidelines
          .split('\n')
          .map((g) => g.trim())
          .filter(Boolean)
          .slice(0, 10),
        eventsEnabled,
        eventAccess: access(whoCreate),
        discussionsEnabled,
        discussionAccess: access(whoParticipate),
      };
      await createCommunity(body);
      router.back();
      setTimeout(() => Alert.alert('Community created', `“${body.name}” is live. Find it under Discover.`), 200);
    } catch (e: any) {
      Alert.alert('Could not create community', e?.message ?? 'Please try again.');
    } finally {
      setCreating(false);
    }
  };
  const toggleCategory = (v: string) => setCategories((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={4}
          paddingVertical={2}
          borderBottomWidth={1}
          borderColor="border"
        >
          <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size="lg" color="text" />
          </Pressable>
          <Text variant="title">New Community</Text>
          <Button variant="soft" color="neutral" size={2} onPress={() => Alert.alert('Draft', 'Saved (stub).')}>Save</Button>
        </Box>

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* Basics */}
          <Section>
            <TextField
              label="Community name"
              placeholder="e.g., Founders Club"
              value={name}
              onChangeText={setName}
              maxLength={120}
              size={3}
              helperText={`${name.length}/120`}
            />
            <Box gap={2}>
              <Text variant="label" color="text">Category</Text>
              <TagRow options={CATEGORIES} selected={(v) => categories.includes(v)} onToggle={toggleCategory} />
            </Box>
            <Box gap={2}>
              <Text variant="label" color="text">Cover image</Text>
              <Pressable onPress={pickCover} accessibilityRole="button" accessibilityLabel="Upload community cover image">
                <Box
                  height={96}
                  borderRadius={4}
                  overflow="hidden"
                  backgroundColor="surfaceHover"
                  alignItems="center"
                  justifyContent="center"
                  borderWidth={1}
                  borderColor="border"
                >
                  {coverUri ? (
                    <Image source={{ uri: coverUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Icon name="image" size="md" color="textSubtle" />
                  )}
                </Box>
              </Pressable>
            </Box>
            <Box gap={2}>
              <Text variant="label" color="text">Community icon</Text>
              <Pressable onPress={pickIcon} accessibilityRole="button" accessibilityLabel="Upload community icon">
                <Box
                  width={64}
                  height={64}
                  borderRadius="full"
                  overflow="hidden"
                  backgroundColor="surfaceHover"
                  alignItems="center"
                  justifyContent="center"
                  borderWidth={1}
                  borderColor="border"
                >
                  {iconUri ? (
                    <Image source={{ uri: iconUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Icon name="camera" size="md" color="textSubtle" />
                  )}
                </Box>
              </Pressable>
            </Box>
            <TextArea
              label="Description"
              placeholder="What is this community about?"
              value={description}
              onChangeText={setDescription}
              size={3}
            />
          </Section>

          {/* Type & visibility */}
          <Section>
            <Box gap={2}>
              <Text variant="label" color="text">Type</Text>
              <TagRow options={TYPES} selected={(v) => v === type} onToggle={setType} />
            </Box>
            <Box gap={2}>
              <Text variant="label" color="text">Visibility</Text>
              <TagRow options={VISIBILITY} selected={(v) => v === visibility} onToggle={setVisibility} />
            </Box>
          </Section>

          {/* Guidelines */}
          <Section title="Guidelines">
            <TextArea
              label="Community guidelines"
              placeholder="Add a guideline (max 100 characters)"
              value={guidelines}
              onChangeText={setGuidelines}
              maxLength={100}
              size={3}
              helperText={`${guidelines.length}/100`}
            />
          </Section>

          {/* Settings */}
          <Section title="Settings">
            <Box gap={3}>
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Checkbox checked={eventsEnabled} onValueChange={setEventsEnabled} accessibilityLabel="Enable community events" />
                <Text variant="body">Enable community events</Text>
              </Box>
              {eventsEnabled ? (
                <Box gap={2} paddingLeft={6}>
                  <Text variant="label" color="textMuted">Who can create events?</Text>
                  <TagRow options={WHO} selected={(v) => v === whoCreate} onToggle={setWhoCreate} />
                </Box>
              ) : null}
            </Box>
            <Box gap={3}>
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Checkbox checked={discussionsEnabled} onValueChange={setDiscussionsEnabled} accessibilityLabel="Enable discussions" />
                <Text variant="body">Enable discussions</Text>
              </Box>
              {discussionsEnabled ? (
                <Box gap={2} paddingLeft={6}>
                  <Text variant="label" color="textMuted">Who is allowed to participate?</Text>
                  <TagRow options={WHO} selected={(v) => v === whoParticipate} onToggle={setWhoParticipate} />
                </Box>
              ) : null}
            </Box>
          </Section>

          {/* Create */}
          <Box padding={4}>
            <Button variant="solid" color="accent" size={3} disabled={!canCreate} loading={creating} onPress={create}>Create Community</Button>
          </Box>
          <Box height={24} />
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
