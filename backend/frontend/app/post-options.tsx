/**
 * Post Options — the post "More" action sheet. Figma 4038:10281 (frame "Option" 4038:10587).
 * A bottom sheet: drag handle + a wrapping grid of icon-button actions with labels.
 * Two variants, chosen by who owns the post (resolved here from GET /posts/:id +
 * /auth/me, so callers only have to pass the id):
 *   others' → Send / Share / Save / Copy Link / Mute / Report / Disconnect
 *   own     → Send / Share / Save / Copy Link / Edit / Delete
 *   POST /posts/:id/share · /report · /mute-author · PATCH+DELETE /posts/:id
 *   DELETE /connections/:id (disconnect, resolved from GET /connections)
 * NOTE: the DS icon set has no dedicated mute / report / disconnect glyphs — nearest
 * available icons are used (bell / lock / minus). Copy Link uses a canonical
 * hatch.app/post/:id URL (no web host finalised yet). Figma's "See Less" action is omitted
 * — there's no feed-preference endpoint to back it (would be a no-op).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Box, Text, IconButton } from '@hatch/ui';
import type { ComponentProps } from 'react';
import { useEngagement } from '@/lib/engagement';
import { useConnections } from '@/lib/connections';
import { useProfile } from '@/lib/profile';
import { ReportSheet } from '@/components/moderation/ReportSheet';

type IconName = ComponentProps<typeof IconButton>['name'];
type Action = { label: string; icon: IconName; color?: 'neutral' | 'error'; onPress: () => void };

export default function PostOptionsScreen() {
  const { id, own } = useLocalSearchParams<{ id?: string; own?: string }>();
  const postId = id ? String(id) : null;
  const { toggleSave, getPost, deletePost, sharePost, reportPost, muteAuthor } = useEngagement();
  const { list: listConnections, remove: removeConnection } = useConnections();
  const { me } = useProfile();

  // `own` may be passed by the caller; otherwise resolve it from the post's author.
  const [isOwn, setIsOwn] = useState(own === '1');
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [contentText, setContentText] = useState('');
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!postId) return;
    let live = true;
    Promise.all([getPost(postId), me().catch(() => ({ id: null, username: null }))])
      .then(([p, mine]) => {
        if (!live) return;
        setAuthorId(p?.author?.id ?? null);
        setContentText(p?.contentText ?? '');
        if (p?.author?.id && mine.id) setIsOwn(p.author.id === mine.id);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [postId, getPost, me]);

  /** Close the sheet, then report the outcome (an Alert over a closing modal is lost). */
  const closeThen = useCallback((fn: () => void) => {
    router.back();
    setTimeout(fn, 200);
  }, []);

  const notify = (title: string, message: string) => closeThen(() => Alert.alert(title, message));

  const save = () => {
    if (!postId) return;
    toggleSave(postId)
      .then((r) => notify(r.saved ? 'Saved' : 'Removed', r.saved ? 'Added to your saved posts.' : 'Removed from your saved posts.'))
      .catch((e: any) => notify('Could not save', e?.message ?? 'Please try again.'));
  };

  const goSend = () => closeThen(() => router.push(postId ? { pathname: '/send', params: { postId } } : '/send'));

  /** Copy a shareable link to the post. No public web host is defined yet, so this uses a
   *  canonical hatch.app/post/:id form (adjust when the web/deep-link host is finalised). */
  const copyLink = async () => {
    if (!postId) return;
    try {
      await Clipboard.setStringAsync(`https://hatch.app/post/${postId}`);
      notify('Link copied', 'The post link is on your clipboard.');
    } catch (e: any) {
      notify('Could not copy', e?.message ?? 'Please try again.');
    }
  };

  /** Native share sheet + the server-side share counter. */
  const share = async () => {
    if (!postId) return;
    try {
      await Share.share({ message: contentText ? `${contentText}\n\n— on Hatch` : 'Check this out on Hatch' });
      await sharePost(postId);
    } catch {
      /* dismissing the OS sheet is not an error */
    }
    router.back();
  };

  const edit = () => {
    if (!postId) return;
    closeThen(() => router.push({ pathname: '/compose', params: { editId: postId } }));
  };

  const confirmDelete = () => {
    if (!postId) return;
    Alert.alert('Delete post?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          deletePost(postId)
            .then(() => notify('Deleted', 'Your post has been removed.'))
            .catch((e: any) => {
              setBusy(false);
              notify('Could not delete', e?.message ?? 'Please try again.');
            });
        },
      },
    ]);
  };

  const mute = () => {
    if (!postId) return;
    setBusy(true);
    muteAuthor(postId)
      .then(() => notify('Muted', "You will not see this author's posts in your feed."))
      .catch((e: any) => {
        setBusy(false);
        notify('Could not mute', e?.message ?? 'Please try again.');
      });
  };

  /** Disconnect needs the connection row id, which only the list exposes. */
  const disconnect = () => {
    if (!authorId) return notify('Not connected', 'You are not connected to this person.');
    Alert.alert('Remove connection?', 'They will no longer be in your network.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const { connections } = await listConnections('accepted');
            const row = connections.find((c) => c.user?.id === authorId);
            if (!row) {
              setBusy(false);
              return notify('Not connected', 'You are not connected to this person.');
            }
            await removeConnection(row.id);
            notify('Removed', 'You are no longer connected.');
          } catch (e: any) {
            setBusy(false);
            notify('Could not remove', e?.message ?? 'Please try again.');
          }
        },
      },
    ]);
  };

  const actions: Action[] = isOwn
    ? [
        { label: 'Send', icon: 'send', onPress: goSend },
        { label: 'Share', icon: 'share', onPress: share },
        { label: 'Save', icon: 'bookmark', onPress: save },
        { label: 'Copy Link', icon: 'link', onPress: copyLink },
        { label: 'Edit', icon: 'edit', onPress: edit },
        { label: 'Delete', icon: 'trash', color: 'error', onPress: confirmDelete },
      ]
    : [
        { label: 'Send', icon: 'send', onPress: goSend },
        { label: 'Share', icon: 'share', onPress: share },
        { label: 'Save', icon: 'bookmark', onPress: save },
        { label: 'Copy Link', icon: 'link', onPress: copyLink },
        { label: 'Mute', icon: 'bell', onPress: mute },
        { label: 'Report', icon: 'lock', color: 'error', onPress: () => setReporting(true) },
        { label: 'Disconnect', icon: 'minus', color: 'error', onPress: disconnect },
      ];

  return (
    <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <Box
        backgroundColor="bg"
        borderTopLeftRadius={6}
        borderTopRightRadius={6}
        style={{
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: -4 },
          elevation: 12,
        }}
      >
        <SafeAreaView edges={['bottom']}>
          <Box alignItems="center" paddingTop={3} paddingBottom={2}>
            <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
          </Box>
          <Box flexDirection="row" flexWrap="wrap" paddingHorizontal={2} paddingVertical={4}>
            {actions.map((a) => (
              <Box
                key={a.label}
                alignItems="center"
                gap={2}
                paddingVertical={3}
                style={{ width: '20%' }}
              >
                <IconButton
                  name={a.icon}
                  accessibilityLabel={a.label}
                  variant="soft"
                  color={a.color ?? 'neutral'}
                  size={4}
                  disabled={busy}
                  onPress={a.onPress}
                />
                <Text
                  variant="caption"
                  color={a.color === 'error' ? 'dangerText' : 'text'}
                  numberOfLines={1}
                >
                  {a.label}
                </Text>
              </Box>
            ))}
          </Box>
        </SafeAreaView>
      </Box>

      <ReportSheet
        visible={reporting}
        title="Report post"
        onClose={() => setReporting(false)}
        onSubmit={async (reason, detail) => {
          if (!postId) return;
          await reportPost(postId, reason, detail);
          notify('Report sent', 'Thanks — our team will take a look.');
        }}
      />
    </Box>
  );
}
