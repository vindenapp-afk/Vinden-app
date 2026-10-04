import { Header } from "../communities/communityUi";
import { useState } from "react";
import { ImageBackground, Pressable, ScrollView } from "react-native";
import { router } from "expo-router";
import { Box, Text, IconButton, Button, Badge, Icon } from "@hatch/ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import {
  useCompany,
  useCompanyTab,
  useCompanyJobs,
  useFollowCompany,
} from "../../services/company.hooks";
import {
  compactCount,
  SIZE_LABELS,
  TYPE_LABELS,
  STAGE_LABELS,
} from "../../services/company";

const TABS = ["Overview", "Jobs", "People", "About"] as const;

function OverviewTab({ id }: { id: string }) {
  const { data } = useCompanyTab(id, "overview") as { data: any };
  const rails = [
    ["Highlights", data.highlights],
    ["Recent posts", data.posts],
    ["Blogs", data.blogs],
  ].filter(([, items]: any) => (items ?? []).length > 0);

  if (rails.length === 0) {
    return (
      <Text variant="body" color="textMuted">
        This company hasn&apos;t posted anything yet.
      </Text>
    );
  }
  return (
    <Box gap={5}>
      {rails.map(([label, items]: any) => (
        <Box key={label as string} gap={2}>
          <Text variant="title">{label}</Text>
          <Box gap={2}>
            {items.map((r: any) => (
              <Text
                key={r.postId}
                variant="body"
                color="textMuted"
                numberOfLines={2}
              >
                {r.contentText || r.job?.roleTitle || "Untitled"}
              </Text>
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

function JobsTab({ id }: { id: string }) {
  const { data } = useCompanyJobs(id);
  if (data.jobs.length === 0)
    return (
      <Text variant="body" color="textMuted">
        No open roles right now.
      </Text>
    );
  return (
    <Box>
      {data.jobs.map((job: any) => (
        <Pressable
          key={job.id}
          onPress={() => router.push(`/jobs/${job.id}` as any)}
        >
          <Box
            flexDirection="row"
            alignItems="center"
            gap={3}
            paddingVertical={3}
            borderBottomWidth={1}
            style={{ borderColor: "rgba(0,0,0,0.06)" }}
          >
            <Box
              width={44}
              height={44}
              borderRadius={3}
              style={{ backgroundColor: job.company.logoColor }}
            />
            <Box flex={1}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {job.title}
              </Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>
                {job.location} · {job.employmentLabel}
              </Text>
            </Box>
          </Box>
        </Pressable>
      ))}
    </Box>
  );
}

function PeopleTab({ id }: { id: string }) {
  const { data } = useCompanyTab(id, "people") as { data: any };
  const members = data.teamMembers ?? [];
  const pymk = data.peopleYouMayKnow ?? [];
  return (
    <Box gap={5}>
      <Box gap={2}>
        <Text variant="title">Team</Text>
        {members.length === 0 ? (
          <Text variant="body" color="textMuted">
            No team members listed.
          </Text>
        ) : (
          members.map((m: any) => (
            <Pressable
              key={m.userId}
              disabled={!m.username}
              onPress={() =>
                m.username && router.push(`/profile/${m.username}` as any)
              }
            >
              <Box
                flexDirection="row"
                alignItems="center"
                gap={3}
                paddingVertical={2}
              >
                <Box
                  width={36}
                  height={36}
                  borderRadius="full"
                  backgroundColor="border"
                />
                <Box flex={1}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {m.name}
                  </Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {m.headline || m.role}
                  </Text>
                </Box>
              </Box>
            </Pressable>
          ))
        )}
      </Box>
      {pymk.length > 0 ? (
        <Box gap={2}>
          <Text variant="title">People you may know</Text>
          {pymk.map((m: any) => (
            <Box
              key={m.userId}
              flexDirection="row"
              alignItems="center"
              gap={3}
              paddingVertical={2}
            >
              <Box
                width={36}
                height={36}
                borderRadius="full"
                backgroundColor="border"
              />
              <Text variant="bodyStrong">{m.name}</Text>
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

function AboutTab({ id }: { id: string }) {
  const { data } = useCompanyTab(id, "about") as { data: any };
  const rows = [
    ["Size", data.size ? SIZE_LABELS[data.size] : null],
    ["Type", data.companyType ? TYPE_LABELS[data.companyType] : null],
    ["Stage", data.investmentStage ? STAGE_LABELS[data.investmentStage] : null],
    ["Website", data.websiteUrl],
    ["Locations", (data.locations ?? []).join(", ") || null],
  ].filter(([, v]) => !!v);

  return (
    <Box gap={4}>
      {data.description ? (
        <Text variant="body" color="textMuted">
          {data.description}
        </Text>
      ) : null}
      <Box gap={2}>
        {rows.map(([label, value]) => (
          <Box
            key={label as string}
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <Text variant="body" color="textMuted">
              {label}
            </Text>
            <Text
              variant="bodyStrong"
              style={{ maxWidth: 200, textAlign: "right" }}
            >
              {value}
            </Text>
          </Box>
        ))}
      </Box>
      {(data.benefits ?? []).length > 0 ? (
        <Box gap={2}>
          <Text variant="title">Benefits</Text>
          <Box gap={1}>
            {data.benefits.map((b: string) => (
              <Box key={b} flexDirection="row" gap={2}>
                <Text variant="body" color="textMuted">
                  •
                </Text>
                <Text variant="body" color="textMuted" style={{ flex: 1 }}>
                  {b}
                </Text>
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

function CompanyView({ id }: { id: string }) {
  const { data: company } = useCompany(id);
  const follow = useFollowCompany(id);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const isMember = company.myRole != null;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <Header title={company.name} fallback="/(tabs)/home" />
      <ImageBackground
        source={company.banner ? { uri: company.banner } : undefined}
        style={{
          height: 110,
          backgroundColor: company.banner ? undefined : company.logoColor,
        }}
      ></ImageBackground>

      <Box paddingHorizontal={4} gap={3} style={{ marginTop: -28 }}>
        <ImageBackground
          source={company.logoUrl ? { uri: company.logoUrl } : undefined}
          imageStyle={{ borderRadius: 12 }}
          style={{
            width: 60,
            height: 60,
            borderRadius: 12,
            borderWidth: 3,
            backgroundColor: company.logoUrl ? undefined : company.logoColor,
            borderColor: "white",
          }}
        />
        <Box flexDirection="row" alignItems="center" gap={2}>
          <Text variant="heading">{company.name}</Text>
          {company.isVerified ? (
            <Icon name="check" size="sm" color="accent" />
          ) : null}
        </Box>
        {company.tagline ? (
          <Text variant="body" color="textMuted">
            {company.tagline}
          </Text>
        ) : null}

        <Box flexDirection="row" alignItems="center" gap={4} flexWrap="wrap">
          <Text variant="caption" color="textMuted">
            {compactCount(company.followerCount)} followers
          </Text>
          <Text variant="caption" color="textMuted">
            {compactCount(company.employeeCount)} employees
          </Text>
          {company.locations[0] ? (
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Icon name="location" size="sm" color="textMuted" />
              <Text variant="caption" color="textMuted">
                {company.locations[0]}
              </Text>
            </Box>
          ) : null}
        </Box>

        {company.industryTags.length > 0 ? (
          <Box flexDirection="row" flexWrap="wrap" gap={2}>
            {company.industryTags.map((t: string) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </Box>
        ) : null}

        <Box flexDirection="row" gap={2}>
          <Box flex={1}>
            <Button
              size={3}
              variant={company.isFollowing ? "soft" : "solid"}
              color={company.isFollowing ? "neutral" : "accent"}
              disabled={follow.isPending}
              onPress={() => follow.mutate(!company.isFollowing)}
            >
              {company.isFollowing ? "Following" : "Follow"}
            </Button>
          </Box>
          {isMember ? (
            <Button
              size={3}
              variant="soft"
              color="neutral"
              onPress={() => router.push(`/company/${id}/dashboard` as any)}
            >
              Dashboard
            </Button>
          ) : null}
        </Box>

        <Box
          flexDirection="row"
          alignItems="center"
          gap={5}
          paddingTop={1}
          borderBottomWidth={1}
          style={{ borderColor: "rgba(0,0,0,0.08)" }}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Box flexDirection="row" gap={5}>
              {TABS.map((t) => (
                <Pressable key={t} onPress={() => setTab(t)}>
                  <Box
                    paddingBottom={2}
                    borderBottomWidth={2}
                    style={{
                      borderColor: tab === t ? "#2977ff" : "transparent",
                    }}
                  >
                    <Text
                      variant="bodyStrong"
                      color={tab === t ? "accentText" : "textMuted"}
                    >
                      {t}
                    </Text>
                  </Box>
                </Pressable>
              ))}
            </Box>
          </ScrollView>
        </Box>

        <Box paddingTop={2}>
          <QueryBoundary key={`${id}-${tab}`}>
            {tab === "Overview" && <OverviewTab id={id} />}
            {tab === "Jobs" && <JobsTab id={id} />}
            {tab === "People" && <PeopleTab id={id} />}
            {tab === "About" && <AboutTab id={id} />}
          </QueryBoundary>
        </Box>
      </Box>
    </ScrollView>
  );
}

// Port of frontend/src/features/company/CompanyScreen.jsx.
export default function CompanyScreen({ id }: { id: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Box
            flex={1}
            alignItems="center"
            justifyContent="center"
            gap={3}
            paddingHorizontal={6}
          >
            <Text variant="body" color="textMuted">
              {(err as any)?.message || "Company not found."}
            </Text>
            <Button onPress={() => router.replace("/(tabs)/home")}>
              Back to Home
            </Button>
            <Button variant="soft" color="neutral" onPress={retry}>
              Retry
            </Button>
          </Box>
        )}
      >
        <CompanyView id={id} />
      </QueryBoundary>
    </Box>
  );
}
