/**
 * Blog Editor — Figma 5664:28571 ("+ New Blog / Blog Writer").
 * Title + description + Markdown body + cover + tags + audience, with Save-draft and
 * Publish. Wired to the editor API:
 *   POST /blogs (create) · GET /blogs/:id (prefill) · PATCH /blogs/:id (edit)
 * Open with `?id=` to edit an existing article. The backend stores the body as
 * Markdown verbatim, so the "content blocks" of the Figma frame are a Markdown
 * field here plus a preview toggle — no block model exists server-side.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, Tag, TextField, TextArea } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useContentEditor, type BlogVisibility } from '@/lib/content';
import { useMediaUpload } from '@/lib/media';

const AUDIENCES: { label: string; value: BlogVisibility }[] = [
  { label: 'Everyone', value: 'everyone' },
  { label: 'Connections', value: 'connections' },
];

export default function BlogScreen() {
  const theme = useTheme<Theme>();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const postId = id ? String(id) : null;
  const isEdit = !!postId;
  const { createBlog, getBlog, updateBlog } = useContentEditor();
  const { uploadPostImage } = useMediaUpload();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contentMd, setContentMd] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [audienceIdx, setAudienceIdx] = useState(0);
  const [coverMediaId, setCoverMediaId] = useState<string | undefined>(undefined);
  const [coverPreview, setCoverPreview] = useState<string | undefined>(undefined);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!postId) return;
    let live = true;
    getBlog(postId)
      .then((b) => {
        if (!live) return;
        setTitle(b.title);
        setDescription(b.description ?? '');
        setContentMd(b.contentMd);
        setTags(b.tags ?? []);
        const idx = AUDIENCES.findIndex((a) => a.value === b.visibility);
        if (idx >= 0) setAudienceIdx(idx);
      })
      .catch((e: any) => Alert.alert('Could not load blog', e?.message ?? 'Please try again.'))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [postId, getBlog]);

  const canSave = title.trim().length > 0 && contentMd.trim().length > 0 && !saving && !loading;

  const addTag = () => {
    const t = tagDraft.trim();
    if (t && !tags.includes(t) && tags.length < 10) setTags((x) => [...x, t]);
    setTagDraft('');
  };

  const pickCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to add a cover.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (res.canceled) return;
    const a = res.assets[0];
    setCoverPreview(a.uri);
    try {
      const mediaId = await uploadPostImage({ uri: a.uri, mimeType: a.mimeType, fileSize: a.fileSize });
      setCoverMediaId(mediaId);
    } catch (e: any) {
      setCoverPreview(undefined);
      Alert.alert('Could not upload cover', e?.message ?? 'Please try again.');
    }
  };

  const save = async (status: 'published' | 'draft') => {
    if (!canSave) return;
    setSaving(true);
    const body = {
      title: title.trim(),
      description: description.trim() || undefined,
      contentMd: contentMd.trim(),
      coverMediaId,
      visibility: AUDIENCES[audienceIdx].value,
      tags: tags.length ? tags : undefined,
    };
    try {
      if (isEdit) await updateBlog(postId!, body);
      else await createBlog({ ...body, status });
      router.back();
    } catch (e: any) {
      Alert.alert(
        status === 'draft' ? 'Could not save draft' : 'Could not publish',
        e?.message ?? 'Please try again.',
      );
      setSaving(false);
    }
  };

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
          <Text variant="title">{isEdit ? 'Edit Blog' : 'Blog Editor'}</Text>
          <Button
            variant="soft"
            color="neutral"
            size={2}
            disabled={!canSave}
            onPress={() => save('draft')}
          >
            {isEdit ? 'Save' : 'Draft'}
          </Button>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Box padding={4} gap={3}>
              <TextField
                label="Blog Title"
                placeholder={'e.g., "The Future of AI"'}
                value={title}
                onChangeText={setTitle}
                maxLength={200}
                size={3}
              />
              <TextArea
                label="Description"
                placeholder="Write a short description for the blog"
                value={description}
                onChangeText={setDescription}
                maxLength={300}
                size={3}
              />

              {/* Cover */}
              <Box gap={2}>
                <Text variant="caption" color="textMuted">Cover image</Text>
                <Pressable onPress={pickCover} accessibilityRole="button" accessibilityLabel="Add cover image">
                  <Box
                    height={160}
                    borderRadius={5}
                    overflow="hidden"
                    backgroundColor="surfaceHover"
                    alignItems="center"
                    justifyContent="center"
                  >
                    {coverPreview ? (
                      <Image source={{ uri: coverPreview }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    ) : (
                      <Box alignItems="center" gap={2}>
                        <Icon name="image" size="lg" color="textSubtle" />
                        <Text variant="label" color="textSubtle">Tap to add a cover</Text>
                      </Box>
                    )}
                  </Box>
                </Pressable>
              </Box>

              {/* Body — Markdown in, preview out */}
              <Box gap={2}>
                <Box flexDirection="row" alignItems="center" justifyContent="space-between">
                  <Text variant="caption" color="textMuted">Content (Markdown)</Text>
                  <Pressable onPress={() => setPreview((p) => !p)} hitSlop={6} accessibilityRole="button">
                    <Text variant="label" color="accent">{preview ? 'Edit' : 'Preview'}</Text>
                  </Pressable>
                </Box>
                {preview ? (
                  <Box borderWidth={1} borderColor="border" borderRadius={5} padding={3} style={{ minHeight: 220 }}>
                    <Text variant="body">
                      {contentMd.trim() || 'Nothing to preview yet.'}
                    </Text>
                  </Box>
                ) : (
                  <Box borderWidth={1} borderColor="border" borderRadius={5} padding={3}>
                    <TextInput
                      multiline
                      placeholder={'# Heading\n\nWrite your article…'}
                      placeholderTextColor={theme.colors.textSubtle}
                      value={contentMd}
                      onChangeText={setContentMd}
                      accessibilityLabel="Blog content"
                      style={{
                        fontSize: 16,
                        lineHeight: 24,
                        color: theme.colors.text,
                        minHeight: 220,
                        textAlignVertical: 'top',
                        padding: 0,
                      }}
                    />
                  </Box>
                )}
              </Box>

              {/* Tags */}
              <Box gap={2}>
                <Text variant="caption" color="textMuted">Tags</Text>
                {tags.length > 0 ? (
                  <Box flexDirection="row" flexWrap="wrap" gap={2}>
                    {tags.map((t) => (
                      <Tag key={t} size="md" selected onPress={() => setTags((x) => x.filter((i) => i !== t))}>
                        {`${t}  ✕`}
                      </Tag>
                    ))}
                  </Box>
                ) : null}
                <Box flexDirection="row" alignItems="flex-end" gap={2}>
                  <Box flex={1}>
                    <TextField
                      placeholder="Add a tag"
                      value={tagDraft}
                      onChangeText={setTagDraft}
                      maxLength={50}
                      onSubmitEditing={addTag}
                      accessibilityLabel="Add a tag"
                    />
                  </Box>
                  <Button variant="soft" color="accent" size={2} disabled={!tagDraft.trim()} onPress={addTag}>Add</Button>
                </Box>
              </Box>

              {/* Audience */}
              <Pressable
                onPress={() => setAudienceIdx((i) => (i + 1) % AUDIENCES.length)}
                accessibilityRole="button"
                accessibilityLabel={`Audience: ${AUDIENCES[audienceIdx].label}`}
              >
                <Box flexDirection="row" alignItems="center" gap={1} alignSelf="flex-start" borderWidth={1} borderColor="accent" borderRadius="full" paddingHorizontal={3} paddingVertical={1}>
                  <Text variant="caption" color="accent">{AUDIENCES[audienceIdx].label}</Text>
                  <Icon name="chevronDown" size="sm" color="accent" />
                </Box>
              </Pressable>

              <Box height={16} />
            </Box>
          </ScrollView>
        )}

        {/* Bottom bar */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={4}
          paddingVertical={3}
          borderTopWidth={1}
          borderColor="border"
        >
          <Button
            variant="soft"
            color="neutral"
            size={3}
            leading={<Icon name="arrowLeft" size="sm" color="textMuted" />}
            onPress={() => router.back()}
          >
            Back
          </Button>
          <Button variant="soft" color="success" size={3} disabled={!canSave} onPress={() => save('published')}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Publish'}
          </Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
