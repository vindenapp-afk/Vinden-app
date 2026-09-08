/**
 * New Post (compose). Figma 4074:6985 / 4107:11692 ("New Post — Written").
 * Header (close / title / save-draft / Post) + avatar + multiline text + optional image +
 * an audience selector. Image attach uses the real picker; publishing uploads any image
 * direct-to-S3 then creates the post via POST /posts. The Home feed refetches on focus,
 * so a new post appears on return. Audience maps to the API's `everyone` / `connections`
 * visibility (posts have no private/"only me" visibility in V1).
 *
 * Edit mode (`?editId=`): prefills from GET /posts/:id and saves with PATCH /posts/:id.
 * The PATCH body only covers text/visibility/location/tags — media is fixed at creation
 * time server-side — so the image tray is read-only while editing.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, TextInput, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useUser } from '@clerk/clerk-expo';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useApiClient } from '@/lib/api';
import { useEngagement } from '@/lib/engagement';
import { useMediaUpload, type PickedImage } from '@/lib/media';

const AUDIENCES = [
  { label: 'Everyone', value: 'everyone' },
  { label: 'Connections', value: 'connections' },
] as const;

// Backend cap: MAX_POST_MEDIA in src/modules/content/schemas/post.schema.ts.
const MAX_IMAGES = 10;

// Post images only — caps the long edge so a phone's 4000px+ camera photo
// doesn't upload at full resolution. Avatar/community/blog pickers are untouched.
const MAX_POST_IMAGE_DIMENSION = 2048;

/** longEdge > maxDimension ? a same-aspect-ratio {width,height} scaled down to it : null (skip resize). */
function computeResizeDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } | null {
  const longEdge = Math.max(width, height);
  if (longEdge <= maxDimension) return null;

  const scale = maxDimension / longEdge;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

async function resizeIfNeeded(asset: ImagePicker.ImagePickerAsset): Promise<PickedImage> {
  const dims = computeResizeDimensions(asset.width, asset.height, MAX_POST_IMAGE_DIMENSION);
  if (!dims) {
    return { uri: asset.uri, mimeType: asset.mimeType, fileSize: asset.fileSize };
  }

  const context = ImageManipulator.manipulate(asset.uri);
  context.resize(dims);
  const rendered = await context.renderAsync();
  const result = await rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.6,
  });
  return { uri: result.uri, mimeType: 'image/jpeg', fileSize: undefined };
}

export default function ComposeScreen() {
  const theme = useTheme<Theme>();
  const { communityId, editId } = useLocalSearchParams<{ communityId?: string; editId?: string }>();
  const { post: postApi } = useApiClient();
  const { getPost, updatePost } = useEngagement();
  const { uploadPostImage } = useMediaUpload();
  const { user } = useUser();
  const authorName = user?.firstName || user?.username || 'You';
  const isEdit = !!editId;
  const [text, setText] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>([]); // edit mode: urls, read-only
  const [audienceIdx, setAudienceIdx] = useState(0);
  const [posting, setPosting] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const canPost = (text.trim().length > 0 || images.length > 0 || existingImages.length > 0) && !loading;

  // Edit mode: prefill from the post we're editing.
  useEffect(() => {
    if (!editId) return;
    let live = true;
    getPost(String(editId))
      .then((p) => {
        if (!live) return;
        setText(p?.contentText ?? '');
        setExistingImages((p?.media ?? []).map((m: any) => m.url).filter(Boolean));
        const idx = AUDIENCES.findIndex((a) => a.value === p?.visibility);
        if (idx >= 0) setAudienceIdx(idx);
      })
      .catch((e: any) => Alert.alert('Could not load post', e?.message ?? 'Please try again.'))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [editId, getPost]);

  const pickImage = async () => {
    if (isEdit) {
      Alert.alert('Photos are fixed', 'Images can’t be changed after posting. Edit the text instead.');
      return;
    }
    if (images.length >= MAX_IMAGES) {
      Alert.alert('Limit reached', `You can attach up to ${MAX_IMAGES} images.`);
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach images.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      allowsMultipleSelection: true,
      selectionLimit: MAX_IMAGES - images.length,
    });
    if (!res.canceled) {
      const picked = await Promise.all(res.assets.map((a) => resizeIfNeeded(a)));
      setImages((prev) => [...prev, ...picked].slice(0, MAX_IMAGES));
    }
  };

  const post = async () => {
    if (!canPost || posting) return;
    setPosting(true);
    try {
      if (isEdit) {
        await updatePost(String(editId), {
          contentText: text.trim(),
          visibility: AUDIENCES[audienceIdx].value,
        });
        Keyboard.dismiss();
        setTimeout(() => router.back(), 100);
        return;
      }
      let mediaIds: string[] | undefined;
      let postType: 'text' | 'media' = 'text';
      if (images.length > 0) {
        mediaIds = await Promise.all(images.map((img) => uploadPostImage(img)));
        postType = 'media';
      }
      const contentText = text.trim();
      await postApi('/posts', {
        postType,
        visibility: AUDIENCES[audienceIdx].value,
        ...(contentText ? { contentText } : {}),
        ...(mediaIds ? { mediaIds } : {}),
        ...(communityId ? { communityId } : {}),
      });
      Keyboard.dismiss();
      setTimeout(() => router.back(), 100);
    } catch (e: any) {
      Alert.alert(
        isEdit ? 'Could not save' : 'Could not post',
        e?.message ?? 'Something went wrong. Please try again.',
      );
    } finally {
      setPosting(false);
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
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Icon name="close" size="lg" color="text" />
          </Pressable>
          <Text variant="title">{isEdit ? 'Edit Post' : 'New Post'}</Text>
          <Button
            variant="solid"
            color="accent"
            size={2}
            disabled={!canPost || posting}
            onPress={post}
          >
            {posting ? (isEdit ? 'Saving…' : 'Posting…') : isEdit ? 'Save' : 'Post'}
          </Button>
        </Box>

        {/* Community context cue */}
        {communityId ? (
          <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={4} paddingTop={3}>
            <Icon name="user" size="sm" color="accent" />
            <Text variant="caption" color="accent">Posting to this community</Text>
          </Box>
        ) : null}

        {/* Body */}
        <Box flex={1} padding={4} justifyContent="space-between">
          <Box flexDirection="row" gap={3} alignItems="flex-start">
            <CircleAvatar size={40} name={authorName} uri={user?.imageUrl} />
            <Box flex={1} gap={3}>
              <TextInput
                multiline
                autoFocus
                placeholder="What do you want to talk about?"
                placeholderTextColor={theme.colors.textSubtle}
                value={text}
                onChangeText={setText}
                accessibilityLabel="Post text"
                style={{
                  fontSize: 16,
                  lineHeight: 24,
                  color: theme.colors.text,
                  minHeight: 48,
                  textAlignVertical: 'top',
                  padding: 0,
                }}
              />
              {/* Edit mode: the post's existing images, shown but not editable. */}
              {existingImages.length > 0 ? (
                <ScrollView horizontal removeClippedSubviews={false} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  {existingImages.map((uri, idx) => (
                    <Box
                      key={`${uri}-${idx}`}
                      borderRadius={5}
                      overflow="hidden"
                      backgroundColor="surfaceHover"
                      style={{ width: 140, height: 140, marginRight: 8 }}
                    >
                      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    </Box>
                  ))}
                </ScrollView>
              ) : null}
              {images.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {images.map((img, idx) => (
                    <Box
                      key={`${img.uri}-${idx}`}
                      borderRadius={5}
                      overflow="hidden"
                      backgroundColor="surfaceHover"
                      style={{ width: 140, height: 140, marginRight: 8 }}
                    >
                      <Image
                        source={{ uri: img.uri }}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                      <Pressable
                        onPress={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove image ${idx + 1}`}
                        style={{ position: 'absolute', top: 6, right: 6 }}
                      >
                        <Box
                          width={26}
                          height={26}
                          borderRadius="full"
                          alignItems="center"
                          justifyContent="center"
                          style={{ backgroundColor: theme.colors.text }}
                        >
                          <Icon name="close" size="sm" tint={theme.colors.onAccent} />
                        </Box>
                      </Pressable>
                    </Box>
                  ))}
                </ScrollView>
              ) : null}
            </Box>
          </Box>

          {/* Audience selector — bottom-left of the content area (Figma 5761:20482) */}
          <Pressable
            onPress={() => setAudienceIdx((i) => (i + 1) % AUDIENCES.length)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Audience: ${AUDIENCES[audienceIdx].label}`}
            style={{ alignSelf: 'flex-start' }}
          >
            <Box
              flexDirection="row"
              alignItems="center"
              gap={2}
              borderWidth={1}
              borderColor="accent"
              borderRadius="full"
              paddingHorizontal={3}
              paddingVertical={2}
            >
              <Text variant="caption" color="accent">{AUDIENCES[audienceIdx].label}</Text>
              <Icon name="chevronDown" size="sm" color="accent" />
            </Box>
          </Pressable>
        </Box>

        {/* Attach toolbar (keyboard-accessory style). Figma also shows Aa/camera/scan/doc/pen —
            not wired to app features, so honestly limited to photo + location. */}
        <Box
          flexDirection="row"
          alignItems="center"
          gap={5}
          paddingHorizontal={4}
          paddingVertical={3}
          borderTopWidth={1}
          borderColor="border"
        >
          <Pressable
            onPress={pickImage}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Add photos, ${images.length} of ${MAX_IMAGES} selected`}
          >
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Icon name="image" size="md" color={images.length > 0 ? 'accent' : 'textMuted'} />
              {images.length > 0 ? (
                <Text variant="caption" color={images.length >= MAX_IMAGES ? 'accent' : 'textMuted'}>
                  {images.length}/{MAX_IMAGES}
                </Text>
              ) : null}
            </Box>
          </Pressable>
          <Pressable
            onPress={() => Alert.alert('Location', 'Add location (stub).')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Add location"
          >
            <Icon name="location" size="md" color="textMuted" />
          </Pressable>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
