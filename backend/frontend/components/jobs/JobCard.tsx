/**
 * JobCard — a job in the Jobs list. Figma "Jobs / Job Card" (7674:52114).
 * Company header (64px logo + name) → tag row → a nested bordered card with the role,
 * location·mode·salary, recruiter/posted status, and Save / View Job actions.
 *
 * Backend-blocked (flagged): employee count + industry tags aren't in the jobs DTO — the tag row
 * uses matched skills instead of industry tags. View Job uses the accent (Figma's product/solid/12
 * dark-navy shade has no DS token).
 */
import React from 'react';
import { Image, Pressable } from 'react-native';
import { Box, Text, Button, Icon, Tag } from '@hatch/ui';
import type { JobCardVM } from '@/lib/jobs';

/** Verified matches first — the card only has room for four chips. */
function orderMatched(matched: string[], verified: string[]): string[] {
  const v = new Set(verified);
  return [...matched].sort((a, b) => Number(v.has(b)) - Number(v.has(a)));
}

export function JobCard({
  job,
  onPress,
  onSave,
}: {
  job: JobCardVM;
  onPress?: () => void;
  onSave?: () => void;
}) {
  const info = [job.locationLabel, job.workModeLabel, job.salaryLabel].filter(Boolean).join('  ·  ');

  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <Box borderBottomWidth={1} borderColor="border" paddingHorizontal={4} paddingVertical={6} gap={4}>
        {/* Company header — logo 64 + name */}
        <Box flexDirection="row" alignItems="center" gap={3}>
          <Box
            width={64}
            height={64}
            borderRadius={4}
            borderWidth={1}
            borderColor="border"
            backgroundColor="surfaceHover"
            overflow="hidden"
            alignItems="center"
            justifyContent="center"
          >
            {job.companyLogo ? (
              <Image source={{ uri: job.companyLogo }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Text variant="heading" color="textMuted">{job.companyName.charAt(0)}</Text>
            )}
          </Box>
          <Box flex={1} gap={1}>
            <Text variant="bodyStrong" numberOfLines={1}>{job.companyName}</Text>
            {job.companyTagline ? (
              <Text variant="label" color="text" numberOfLines={1}>{job.companyTagline}</Text>
            ) : null}
            {/* Employee count + industry tags aren't in the jobs DTO. */}
          </Box>
        </Box>

        {/* Tag row — matched skills (Figma shows company industry tags; not in the DTO) */}
        {job.matchedSkills.length > 0 ? (
          <Box flexDirection="row" alignItems="center" gap={3} flexWrap="wrap">
            {orderMatched(job.matchedSkills, job.verifiedSkills)
              .slice(0, 4)
              .map((s) => (
                <Tag key={s} size="sm" selected={job.verifiedSkills.includes(s)}>
                  {job.verifiedSkills.includes(s) ? `✓ ${s}` : s}
                </Tag>
              ))}
          </Box>
        ) : null}

        {/* Nested job card — role + info + status + actions */}
        <Box borderWidth={1} borderColor="border" borderRadius={4} padding={3} gap={3}>
          <Box gap={1}>
            <Text variant="bodyStrong" numberOfLines={2}>{job.roleTitle}</Text>
            {info ? (
              <Text variant="label" color="text" numberOfLines={2}>{info}</Text>
            ) : null}
          </Box>

          <Box gap={1}>
            {job.recruiterActive ? (
              <Text variant="caption" color="successText">RECRUITER RECENTLY ACTIVE</Text>
            ) : job.urgent ? (
              <Text variant="caption" color="accentText">HIRING URGENTLY</Text>
            ) : job.hasApplied ? (
              <Text variant="caption" color="successText">APPLIED</Text>
            ) : null}
            <Text variant="caption" color="textSubtle">{job.postedLabel.toUpperCase()}</Text>
          </Box>

          <Box flexDirection="row" alignItems="center" gap={2}>
            <Box flex={1}>
              <Button
                variant="soft"
                color={job.isSaved ? 'accent' : 'neutral'}
                size={1}
                leading={<Icon name="bookmark" size="sm" color={job.isSaved ? 'accent' : 'textMuted'} />}
                onPress={onSave}
              >
                {job.isSaved ? 'Saved' : 'Save'}
              </Button>
            </Box>
            <Box flex={1}>
              <Button variant="solid" color="accent" size={1} onPress={onPress}>
                View Job
              </Button>
            </Box>
          </Box>
        </Box>
      </Box>
    </Pressable>
  );
}

export default JobCard;
