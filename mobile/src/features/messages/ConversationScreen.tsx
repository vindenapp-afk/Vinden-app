import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet } from "../../components/BottomSheet";
import { Label, Pill, Notice, C } from "../communities/communityUi";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from "react-native";
import { router } from "expo-router";
import {
  Box,
  Text,
  IconButton,
  TextField,
  Avatar,
  Icon,
  Button,
  Spinner,
} from "@hatch/ui";
import {
  QueryBoundary,
  DefaultErrorState,
} from "../../components/QueryBoundary";
import { useAuth } from "../../state/AuthProvider";
import { useSocketEmit, useSocketEvent } from "../../realtime/SocketProvider";
import {
  useThread,
  useSendMessage,
  useMarkRead,
  useConversationPrefs,
  useConversationMeta,
  useConversationPresence,
} from "../../services/messages.hooks";
import { dayLabel } from "../../services/messages";
import { useMediaUpload } from "../../services/media.hooks";
import { pickImage } from "../../utils/pickImage";

// Port of frontend/src/features/messages/ConversationScreen.jsx — drops the
// inline reply preview; image attachments go through the shared media pipeline.
function Bubble({ message, isGroup }: { message: any; isGroup: boolean }) {
  const mine = message.from === "me";
  return (
    <Box alignItems={mine ? "flex-end" : "flex-start"} marginBottom={3}>
      {isGroup && !mine && message.sender ? (
        <Text
          variant="caption"
          color="textMuted"
          style={{ marginBottom: 4, marginLeft: 8 }}
        >
          {message.sender}
        </Text>
      ) : null}
      <Box
        maxWidth="78%"
        paddingHorizontal={4}
        paddingVertical={3}
        borderRadius={5}
        style={{
          borderBottomRightRadius: mine ? 4 : 20,
          borderBottomLeftRadius: mine ? 20 : 4,
          backgroundColor: mine ? "#2979ff" : "#ffffff",
        }}
      >
        {message.image ? (
          <Image
            source={{ uri: message.image }}
            accessibilityLabel="Photo"
            style={{
              width: 200,
              height: 200,
              borderRadius: 8,
              marginBottom: message.text ? 8 : 0,
            }}
            resizeMode="cover"
          />
        ) : null}
        {message.text ? (
          <Text variant="body" style={{ color: mine ? "white" : undefined }}>
            {message.text}
          </Text>
        ) : null}
      </Box>
      <Box flexDirection="row" alignItems="center" gap={1} marginTop={1}>
        <Text variant="caption" color="textMuted">
          {message.time}
        </Text>
        {mine && message.read ? (
          <Text variant="caption" color="textMuted">
            ✓✓
          </Text>
        ) : null}
      </Box>
    </Box>
  );
}

function Thread({ conversationId }: { conversationId: string }) {
  const { user } = useAuth();
  const meId = user?.id as string;
  const emit = useSocketEmit();

  const meta = useConversationMeta(conversationId) as any;
  const { data } = useThread(conversationId, meId, useSocketEvent);
  const send = useSendMessage(conversationId);
  const upload = useMediaUpload();
  const markRead = useMarkRead(conversationId);
  const prefs = useConversationPrefs(conversationId);

  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false),
    [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [muted, setMuted] = useState(meta?.muted ?? false);
  const [peerTyping, setPeerTyping] = useState(false);
  const typingStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useConversationPresence(emit, conversationId);

  useSocketEvent("TYPING", (d: any) => {
    if (d?.conversationId !== conversationId || d?.userId === meId) return;
    setPeerTyping(!!d.isTyping);
  });

  const newestId = data.raw[data.raw.length - 1]?.id;
  useEffect(() => {
    if (newestId) markRead.mutate(newestId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId]);

  const isGroup = meta?.type === "community" || meta?.type === "group";
  const title = meta?.name ?? "Conversation";

  const onDraftChange = (v: string) => {
    setDraft(v);
    emit("TYPING_START", { conversationId });
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingStopRef.current = setTimeout(
      () => emit("TYPING_STOP", { conversationId }),
      1500,
    );
  };

  const doSend = () => {
    const text = draft.trim();
    if (!text || send.isPending) return;
    setError("");
    send.mutate(text, {
      onSuccess: () =>
        setDraft((current) => (current.trim() === text ? "" : current)),
      onError: (e: any) => setError(e.message),
    });
    emit("TYPING_STOP", { conversationId });
  };

  const attach = async () => {
    try {
      const picked = await pickImage();
      if (!picked) return;
      const { mediaId } = await upload.mutateAsync({
        file: picked.blob,
        kind: "chat_image",
      });
      send.sendImage({ attachmentMediaId: mediaId });
    } catch (e: any) {
      setError(e?.message || "Could not send photo. Try again.");
    }
  };

  const toggleMute = () => {
    const next = !muted;
    prefs.mutate(
      { isMuted: next },
      {
        onSuccess: () => {
          setMuted(next);
          setMenu(false);
        },
        onError: (e: any) => setError(e.message),
      },
    );
  };

  const openMenu = () => {
    setError("");
    setMenu(true);
  };

  let lastDay: string | null = null;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}
    >
      <Box flex={1} backgroundColor="bg" style={{ paddingTop: insets.top }}>
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={4}
          paddingVertical={3}
          borderBottomWidth={1}
          style={{ borderColor: "rgba(0,0,0,0.08)" }}
        >
          <Box
            flexDirection="row"
            alignItems="center"
            gap={3}
            flex={1}
            style={{ minWidth: 0 }}
          >
            <IconButton
              name="arrowLeft"
              accessibilityLabel="Back"
              variant="ghost"
              color="neutral"
              onPress={() => router.back()}
            />
            <Pressable
              disabled={!meta?.peerUsername}
              onPress={() =>
                meta?.peerUsername &&
                router.push(`/profile/${meta.peerUsername}` as any)
              }
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                flex: 1,
                minWidth: 0,
              }}
            >
              <Avatar
                uri={meta?.avatarUrl ?? undefined}
                name={title}
                size="sm"
              />
              <Box style={{ minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {title}
                </Text>
                {peerTyping ? (
                  <Text variant="caption" color="accentText">
                    typing…
                  </Text>
                ) : meta?.online ? (
                  <Text variant="caption" style={{ color: "#1c7a4d" }}>
                    online
                  </Text>
                ) : null}
                {muted ? (
                  <Text variant="caption" color="textMuted">
                    Muted
                  </Text>
                ) : null}
              </Box>
            </Pressable>
          </Box>
          <IconButton
            name="more"
            accessibilityLabel="More"
            variant="ghost"
            color="neutral"
            onPress={openMenu}
          />
        </Box>

        <FlatList
          data={data.messages}
          keyExtractor={(m: any) => m.id}
          inverted={false}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 8,
            backgroundColor: "#eeeff2",
            flexGrow: 1,
            justifyContent: data.messages.length === 0 ? "center" : undefined,
          }}
          ListEmptyComponent={
            <Text
              variant="body"
              color="textMuted"
              style={{ textAlign: "center" }}
            >
              No messages yet — say hello.
            </Text>
          }
          renderItem={({ item }) => {
            const day = dayLabel(item.createdAt);
            const sep = day !== lastDay ? day : null;
            lastDay = day;
            return (
              <Box>
                {sep ? (
                  <Box alignItems="center" marginBottom={3}>
                    <Text variant="caption" color="textMuted">
                      {sep}
                    </Text>
                  </Box>
                ) : null}
                <Bubble message={item} isGroup={isGroup} />
              </Box>
            );
          }}
          ListFooterComponent={
            peerTyping ? (
              <Text
                variant="caption"
                color="textMuted"
                style={{ marginLeft: 8, marginBottom: 8 }}
              >
                typing…
              </Text>
            ) : undefined
          }
        />

        <Notice message={error} error />
        <Box
          flexDirection="row"
          alignItems="center"
          gap={2}
          paddingHorizontal={4}
          paddingVertical={3}
          borderTopWidth={1}
          style={{
            borderColor: C.line,
            paddingBottom: Math.max(12, insets.bottom),
          }}
        >
          <IconButton
            name="upload"
            accessibilityLabel="Attach photo"
            variant="ghost"
            color="neutral"
            disabled={upload.isPending || send.isSendingImage}
            onPress={attach}
          />
          <Box flex={1}>
            <TextField
              size={3}
              placeholder="Write a message..."
              accessibilityLabel="Message"
              value={draft}
              onChangeText={onDraftChange}
              onSubmitEditing={doSend}
            />
          </Box>
          <IconButton
            name="send"
            accessibilityLabel="Send"
            variant="solid"
            color="accent"
            disabled={!draft.trim() || send.isPending}
            onPress={doSend}
          />
        </Box>
        <BottomSheet visible={menu} onClose={() => setMenu(false)}>
          <View style={{ padding: 20, gap: 16 }}>
            <Label size={20}>Conversation options</Label>
            <Pill
              label={muted ? "Unmute" : "Mute"}
              disabled={prefs.isPending}
              onPress={toggleMute}
            />
            <Notice message={error} error />
            <Pill label="Cancel" tone="gray" onPress={() => setMenu(false)} />
          </View>
        </BottomSheet>
      </Box>
    </KeyboardAvoidingView>
  );
}

export default function ConversationScreen({ id }: { id: string }) {
  return (
    <QueryBoundary
      key={id}
      pending={
        <Box
          flex={1}
          alignItems="center"
          justifyContent="center"
          backgroundColor="bg"
        >
          <Spinner size={3} />
        </Box>
      }
      fallback={(err, retry) => (
        <Box
          flex={1}
          alignItems="center"
          justifyContent="center"
          backgroundColor="bg"
          gap={3}
        >
          <DefaultErrorState error={err} />
          <Button onPress={() => router.replace("/messages" as any)}>
            Back to Messages
          </Button>
          <Button variant="soft" color="neutral" onPress={retry}>
            Retry
          </Button>
        </Box>
      )}
    >
      <Thread conversationId={id} />
    </QueryBoundary>
  );
}
