import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Text } from "../../ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import {
  useCommunity,
  useCommunityMembers,
  useCommunityAdmin,
  useCommunityActions,
} from "../../services/communities.hooks";
import { useDebounced, useSearchResults } from "../../services/search.hooks";
import { useAuth } from "../../state/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import {
  C,
  Header,
  Label,
  MemberRow,
  Notice,
  Pill,
  RoleBadge,
  SearchField,
} from "./communityUi";
type MemberAction = "remove" | "ban";

// What the viewer may do to one member. Mirrors the API (and the web members
// screen): admins can remove or ban anyone but themselves; moderators can ban
// plain members only.
function memberActions(
  myRole: string | null,
  member: any,
  myId: string | undefined,
): MemberAction[] {
  if (!member.id || member.id === myId) return [];
  if (myRole === "admin") return ["remove", "ban"];
  if (
    myRole === "moderator" &&
    member.role !== "admin" &&
    member.role !== "moderator"
  )
    return ["ban"];
  return [];
}

const ACTION_COPY: Record<
  MemberAction,
  {
    label: string;
    title: (name: string) => string;
    body: string;
    confirm: string;
  }
> = {
  remove: {
    label: "Remove from community",
    title: (n) => `Remove ${n}?`,
    body: "They leave the community and can ask to join again later.",
    confirm: "Remove",
  },
  ban: {
    label: "Ban from community",
    title: (n) => `Ban ${n}?`,
    body: "They leave the community and cannot join again unless an admin unbans them.",
    confirm: "Ban",
  },
};

function MembersView({ id, roles = false }: { id: string; roles?: boolean }) {
  const { user } = useAuth();
  const { data: c } = useCommunity(id);
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCommunityMembers(id);
  const admin = useCommunityAdmin(id);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [note, setNote] = useState("");
  const [draftRoles, setDraftRoles] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Member whose action sheet is open; `action` is set once one is picked
  // and the sheet then asks for confirmation.
  const [acting, setActing] = useState<{
    member: any;
    action?: MemberAction;
  } | null>(null);
  const [actionError, setActionError] = useState("");
  const actionBusy = admin.banMember.isPending || admin.removeMember.isPending;
  const closeActions = () => {
    setActing(null);
    setActionError("");
  };
  const runAction = () => {
    if (!acting?.action) return;
    const { member, action } = acting;
    setActionError("");
    const done = {
      onSuccess: closeActions,
      onError: (e: Error) =>
        setActionError(
          e?.message || "Could not update this member. Please try again.",
        ),
    };
    if (action === "ban") admin.banMember.mutate({ userId: member.id }, done);
    else admin.removeMember.mutate(member.id, done);
  };
  const saveRoles = async () => {
    setSaving(true);
    setNote("");
    try {
      for (const [userId, role] of Object.entries(draftRoles)) {
        await admin.setRole.mutateAsync({ userId, role });
        setDraftRoles((old) => {
          const next = { ...old };
          delete next[userId];
          return next;
        });
      }
      setNote("Roles saved.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not save roles.");
    } finally {
      setSaving(false);
    }
  };
  const allowed = c.myRole === "admin";
  const rows = data.members.filter((m: any) =>
    m.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Header
        title={roles ? "Roles" : c.name + " · Members"}
        right={
          roles && allowed ? (
            <Pill
              label={saving ? "Saving…" : "Save Roles"}
              disabled={saving || !Object.keys(draftRoles).length}
              onPress={saveRoles}
            />
          ) : c.joined ? (
            <Pill
              label="+ Invite"
              tone="soft"
              onPress={() => router.push(`/community/${id}/invite` as any)}
            />
          ) : undefined
        }
      />
      <View style={{ padding: 16, gap: 12 }}>
        <SearchField
          label="Search members"
          value={query}
          onChangeText={setQuery}
        />
        <Label>{c.memberCountLabel}</Label>
        {admin.setRole.error ? (
          <Notice error message={admin.setRole.error.message} />
        ) : null}
        {note ? <Notice message={note} /> : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(m: any) => m.id || m.name}
        contentContainerStyle={{
          paddingHorizontal: 16,
          gap: 12,
          paddingBottom: 24,
        }}
        ListEmptyComponent={<Notice message="No matching members." />}
        renderItem={({ item: m }) => (
          <MemberRow
            member={m}
            onPress={() => m.username && router.push(`/profile/${m.username}`)}
            right={
              roles && allowed ? (
                <Pill
                  accessibilityLabel={"Role for " + m.name + ": " + m.roleLabel}
                  label={(draftRoles[m.id] || m.roleLabel) + " ⌄"}
                  tone="soft"
                  disabled={saving}
                  onPress={() => setSelected(m)}
                />
              ) : (
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  {m.role !== "member" ? <RoleBadge role={m.role} /> : null}
                  {!roles && memberActions(c.myRole, m, user?.id).length > 0 ? (
                    <Pill
                      accessibilityLabel={"Actions for " + m.name}
                      label="⋯"
                      tone="soft"
                      onPress={() => setActing({ member: m })}
                    />
                  ) : null}
                </View>
              )
            }
          />
        )}
        ListFooterComponent={
          hasNextPage ? (
            <Pill
              label={isFetchingNextPage ? "Loading…" : "Load more members"}
              tone="soft"
              disabled={isFetchingNextPage}
              onPress={() => fetchNextPage()}
            />
          ) : undefined
        }
      />
      <BottomSheet visible={!!acting} onClose={closeActions}>
        {acting ? (
          <View style={{ padding: 16, gap: 12 }}>
            {acting.action ? (
              <>
                <Label size={20}>
                  {ACTION_COPY[acting.action].title(acting.member.name)}
                </Label>
                <Text>{ACTION_COPY[acting.action].body}</Text>
                {actionError ? <Notice error message={actionError} /> : null}
                <Pill
                  label={
                    actionBusy ? "Working…" : ACTION_COPY[acting.action].confirm
                  }
                  tone="red"
                  disabled={actionBusy}
                  onPress={runAction}
                />
                <Pill
                  label="Cancel"
                  tone="gray"
                  disabled={actionBusy}
                  onPress={closeActions}
                />
              </>
            ) : (
              <>
                <Label size={20}>{acting.member.name}</Label>
                {memberActions(c.myRole, acting.member, user?.id).map(
                  (action) => (
                    <Pill
                      key={action}
                      label={ACTION_COPY[action].label}
                      tone="red"
                      onPress={() => setActing({ ...acting, action })}
                    />
                  ),
                )}
              </>
            )}
          </View>
        ) : null}
      </BottomSheet>
      <BottomSheet visible={!!selected} onClose={() => setSelected(null)}>
        <View style={{ padding: 16, gap: 12 }}>
          <Label size={20}>Choose role</Label>
          {["admin", "moderator", "analyst", "member"].map((role) => (
            <Pill
              key={role}
              label={role[0].toUpperCase() + role.slice(1)}
              tone="soft"
              onPress={() => {
                const m = selected;
                setSelected(null);
                setDraftRoles({ ...draftRoles, [m.id]: role });
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}
// Invitees are found through people search (there is no connection list).
// Picked people are remembered so they stay checked while the query changes.
function InviteView({ id }: { id: string }) {
  const { user } = useAuth();
  const actions = useCommunityActions(id);
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<Record<string, any>>({});
  const [sent, setSent] = useState(false);
  const term = useDebounced(query.trim(), 300);
  const search = useSearchResults(term.length >= 2 ? term : "", "people");
  const found = (search.data?.people ?? []).filter(
    (u: any) => u.id && u.id !== user?.id,
  );
  const rows = [
    ...ids.map((i) => picked[i]).filter(Boolean),
    ...found.filter((u: any) => !ids.includes(u.id)),
  ];
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Header
        title="Invite"
        right={
          <Pill
            label={actions.invite.isPending ? "Sending…" : "Invite"}
            disabled={!ids.length || actions.invite.isPending}
            onPress={() =>
              actions.invite.mutate(ids, {
                onSuccess: () => {
                  setSent(true);
                  setIds([]);
                  setPicked({});
                },
              })
            }
          />
        }
      />
      <View style={{ padding: 16 }}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          label="Search people by name"
        />
        {sent ? <Notice message="Invitations sent." /> : null}
        {actions.invite.error ? (
          <Notice error message={actions.invite.error.message} />
        ) : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(m: any) => m.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        ListEmptyComponent={
          <Notice
            message={
              term.length < 2
                ? "Type at least 2 letters to find people."
                : search.isFetching
                  ? "Searching…"
                  : "No matching people."
            }
          />
        }
        renderItem={({ item: u }) => (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={"Invite " + u.name}
            accessibilityState={{
              checked: ids.includes(u.id),
              disabled: actions.invite.isPending,
            }}
            aria-checked={ids.includes(u.id)}
            disabled={actions.invite.isPending}
            onPress={() => {
              if (ids.includes(u.id)) setIds(ids.filter((i) => i !== u.id));
              else if (ids.length < 20) {
                setIds([...ids, u.id]);
                setPicked({ ...picked, [u.id]: u });
              }
            }}
          >
            <MemberRow
              member={u}
              right={
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: ids.includes(u.id) ? C.blue : C.line,
                    backgroundColor: ids.includes(u.id) ? C.blue : "#fff",
                    alignItems: "center",
                  }}
                >
                  {ids.includes(u.id) ? (
                    <Text style={{ color: "#fff" }}>✓</Text>
                  ) : null}
                </View>
              }
            />
          </Pressable>
        )}
      />
    </View>
  );
}
export function CommunityRolesScreen({ id }: { id: string }) {
  return (
    <QueryBoundary>
      <MembersView id={id} roles />
    </QueryBoundary>
  );
}
export function CommunityInviteScreen({ id }: { id: string }) {
  return (
    <QueryBoundary>
      <InviteView id={id} />
    </QueryBoundary>
  );
}
export default function CommunityMembersScreen({ id }: { id: string }) {
  return (
    <QueryBoundary>
      <MembersView id={id} />
    </QueryBoundary>
  );
}

export function CommunityMemberSummary({ id }: { id: string }) {
  const { data } = useCommunityMembers(id);
  return (
    <View style={{ gap: 16 }}>
      <Label size={20}>Roles</Label>
      {data.members
        .filter((m: any) => m.role !== "member")
        .map((m: any) => (
          <MemberRow
            key={m.id}
            member={m}
            right={<RoleBadge role={m.role} />}
          />
        ))}
      <Pill
        label="Edit roles"
        tone="gray"
        onPress={() => router.push(`/community/${id}/roles` as any)}
      />
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Label>Members</Label>
        <Pill
          label="+ Invite"
          tone="soft"
          onPress={() => router.push(`/community/${id}/invite` as any)}
        />
      </View>
      {data.members.slice(0, 3).map((m: any) => (
        <MemberRow key={m.id} member={m} />
      ))}
      <Pill
        label="View all members"
        tone="gray"
        onPress={() => router.push(`/community/${id}/members`)}
      />
    </View>
  );
}
