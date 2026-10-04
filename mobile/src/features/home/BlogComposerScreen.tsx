import { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Text } from "@hatch/ui";
import { useApi } from "../../state/ApiProvider";
import { useAuth } from "../../state/AuthProvider";
import { createBlog, getBlog, updateBlog } from "../../services/content";
import { QueryBoundary } from "../../components/QueryBoundary";
import { Header, Label, Notice, Pill } from "../communities/communityUi";
import { HOME } from "./homeUi";

type Article = {
  id: string;
  title: string;
  description?: string;
  contentMd: string;
  visibility: "everyone" | "connections";
  author?: { id: string };
};
function Form({ initial }: { initial?: Article }) {
  const api = useApi();
  const qc = useQueryClient();
  const { user } = useAuth();
  const lock = useRef(false);
  const [title, setTitle] = useState(initial?.title || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [content, setContent] = useState(initial?.contentMd || "");
  const [visibility, setVisibility] = useState<"everyone" | "connections">(
    initial?.visibility || "everyone",
  );
  const own = !initial || initial.author?.id === user?.id;
  const mutation = useMutation({
    mutationFn: (status: "published" | "draft") => {
      const body = {
        title: title.trim(),
        description: description.trim(),
        contentMd: content.trim(),
        visibility,
      };
      return initial
        ? updateBlog(api, initial.id, body)
        : createBlog(api, { ...body, status });
    },
    onSuccess: async (result) => {
      const id = result.id || initial?.id;
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["feed"] }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
        qc.invalidateQueries({ queryKey: ["blog", id] }),
        qc.invalidateQueries({ queryKey: ["post", id] }),
      ]);
      router.replace(("/blogs/" + id) as any);
    },
  });
  const valid = own && title.trim().length > 0 && content.trim().length > 0;
  const submit = async (status: "published" | "draft") => {
    if (lock.current || !valid) return;
    lock.current = true;
    try {
      await mutation.mutateAsync(status);
    } catch {
      /* mutation error stays next to the preserved draft */
    } finally {
      lock.current = false;
    }
  };
  const field = (
    label: string,
    value: string,
    change: (value: string) => void,
    maxLength: number,
    multiline = false,
  ) => (
    <View style={{ gap: 8 }}>
      <Label>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={change}
        maxLength={maxLength}
        multiline={multiline}
        editable={own && !mutation.isPending}
        textAlignVertical={multiline ? "top" : "center"}
        style={{
          borderWidth: 1,
          borderColor: HOME.line,
          borderRadius: 12,
          padding: 12,
          minHeight: multiline ? (label === "Article content" ? 240 : 80) : 48,
          color: HOME.dark,
          fontFamily: "Graphik-Regular",
          fontSize: 15,
          lineHeight: 23,
        }}
      />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff" }}>
      <Header
        title={initial ? "Edit article" : "Write a blog"}
        fallback="/(tabs)/home"
        right={
          <Pill
            label={
              mutation.isPending ? "Saving..." : initial ? "Save" : "Publish"
            }
            disabled={!valid || mutation.isPending}
            onPress={() => {
              void submit("published");
            }}
          />
        }
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: HOME.side,
            gap: 20,
            paddingBottom: 48,
          }}
        >
          {!own ? (
            <Notice error message="Only the author can edit this article." />
          ) : (
            <>
              {field("Article title", title, setTitle, 200)}
              {field(
                "Short description",
                description,
                setDescription,
                300,
                true,
              )}
              {field("Article content", content, setContent, 60000, true)}
              <Label>Who can read this?</Label>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                <Pill
                  label="Everyone"
                  tone={visibility === "everyone" ? "blue" : "gray"}
                  disabled={mutation.isPending}
                  onPress={() => setVisibility("everyone")}
                />
                <Pill
                  label="Connections only"
                  tone={visibility === "connections" ? "blue" : "gray"}
                  disabled={mutation.isPending}
                  onPress={() => setVisibility("connections")}
                />
              </View>
              <Notice
                error
                message={
                  mutation.error instanceof Error ? mutation.error.message : ""
                }
              />
              {!initial ? (
                <Pill
                  label="Save draft"
                  tone="gray"
                  disabled={!valid || mutation.isPending}
                  onPress={() => {
                    void submit("draft");
                  }}
                />
              ) : null}
            </>
          )}
          <Pill
            label="Cancel"
            tone="gray"
            disabled={mutation.isPending}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/home")
            }
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
function Existing({ id }: { id: string }) {
  const api = useApi();
  const { data } = useSuspenseQuery({
    queryKey: ["blog", id],
    queryFn: () => getBlog(api, id),
  });
  return <Form key={id} initial={data} />;
}
export default function BlogComposerScreen({ id }: { id?: string }) {
  return id ? (
    <QueryBoundary key={id}>
      <Existing id={id} />
    </QueryBoundary>
  ) : (
    <Form />
  );
}
