import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import {
  useCommunity,
  useCommunityMembers,
  useCommunityAdmin,
  useCommunityActions,
} from "../../services/communities.hooks";
import { useConnections } from "../../services/connections.hooks";
import { connectionName } from "../../services/connections";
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
function MembersView({ id, roles = false }: { id: string; roles?: boolean }) {
  const { data: c } = useCommunity(id);
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCommunityMembers(id);
  const admin = useCommunityAdmin(id);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [note, setNote] = useState("");
  const [draftRoles, setDraftRoles] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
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
              ) : m.role !== "member" ? (
                <RoleBadge role={m.role} />
              ) : null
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
function InviteView({ id }: { id: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useConnections("accepted");
  const actions = useCommunityActions(id);
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [sent, setSent] = useState(false);
  const rows = data.connections
    .map((c: any) => ({ ...c.user, name: connectionName(c.user) }))
    .filter(
      (u: any) => u.id && u.name.toLowerCase().includes(query.toLowerCase()),
    );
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
          label="Search connections"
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
          <Notice message="No matching connections to invite." />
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
            onPress={() =>
              setIds(
                ids.includes(u.id)
                  ? ids.filter((i) => i !== u.id)
                  : ids.length < 20
                    ? [...ids, u.id]
                    : ids,
              )
            }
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
        ListFooterComponent={
          hasNextPage ? (
            <Pill
              label={isFetchingNextPage ? "Loading…" : "Load more connections"}
              tone="soft"
              disabled={isFetchingNextPage}
              onPress={() => fetchNextPage()}
            />
          ) : undefined
        }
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
