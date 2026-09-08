/**
 * WorkCard — a work/portfolio item in the Work feed. Figma "Work / Discover" (4866:27779).
 * Author (avatar + name + headline + verified) + more, title, type · date, summary, intent chips,
 * a cover (colour placeholder — no cover URL in the DTO), and a footer: Vouch (+ count), views,
 * comments. Vouching opens the vouch sheet (skills are picked there).
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { formatWorkCount, type WorkCardVM } from '@/lib/works';

export function WorkCard({
  work,
  onPress,
  onVouch,
  onComment,
  onMore,
}: {
  work: WorkCardVM;
  onPress?: () => void;
  onVouch?: () => void;
  onComment?: () => void;
  onMore?: () => void;
}) {
  const theme = useTheme<Theme>();
  const soft = theme.controlColors[work.accent].soft;
  const vouched = work.myVouchedSkills.length > 0;

  return (
    <Box backgroundColor="bg" borderBottomWidth={1} borderColor="border" padding={4} gap={3}>
      {/* Author */}
      <Box flexDirection="row" alignItems="center" gap={3}>
        <CircleAvatar size={48} name={work.authorName} uri={work.authorAvatar} />
        <Box flex={1}>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Text variant="bodyStrong" numberOfLines={1}>{work.authorName}</Text>
            {work.verified ? <Icon name="check" size="sm" color="accent" /> : null}
          </Box>
          {work.authorRole ? <Text variant="caption" color="textMuted" numberOfLines={1}>{work.authorRole}</Text> : null}
        </Box>
        <IconButton name="more" accessibilityLabel="Work options" variant="soft" color="neutral" size={2} onPress={onMore} />
      </Box>

      {/* Title + meta + summary (tappable → detail) */}
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
        <Box gap={2}>
          <Text variant="title" numberOfLines={2}>{work.title}</Text>
          <Box flexDirection="row" alignItems="center" gap={3} flexWrap="wrap">
            <Text variant="label" color="accent">{work.typeLabel}</Text>
            {work.dateLabel ? (
              <Box flexDirection="row" alignItems="center" gap={1.5}>
                <Icon name="calendar" size="sm" color="textMuted" />
                <Text variant="label" color="textMuted">{work.dateLabel}</Text>
              </Box>
            ) : null}
          </Box>
          {work.summary ? (
            <Text variant="body" color="text" numberOfLines={3} style={{ fontSize: 14, lineHeight: 20 }}>{work.summary}</Text>
          ) : null}

          {/* A work only goes public once verification passes; until then the
              author is the only one who can see it, so say so plainly. */}
          {work.awaitingVerification ? (
            <Box flexDirection="row" alignItems="center" gap={1} paddingVertical={1}>
              <Icon name="eyeOff" size="sm" color="warning" />
              <Text variant="label" color="warning">Only visible to you</Text>
              <Text variant="caption" color="textMuted">· awaiting verification</Text>
            </Box>
          ) : work.workVerified ? (
            <Box flexDirection="row" alignItems="center" gap={1} paddingVertical={1}>
              <Icon name="check" size="sm" color="success" />
              <Text variant="label" color="success">Verified</Text>
              {work.workScore !== null ? (
                <Text variant="caption" color="textMuted">· Score {work.workScore}/100</Text>
              ) : null}
            </Box>
          ) : null}

          {/* Cover (colour placeholder) */}
          <Box style={{ height: 170, backgroundColor: soft.bg }} borderRadius={5} alignItems="center" justifyContent="center">
            <Icon name="image" size="lg" tint={theme.controlColors[work.accent].solid.bg} />
          </Box>
        </Box>
      </Pressable>

      {/* Intents */}
      {work.intents.length > 0 ? (
        <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
          {work.intents.map((i, idx) => (
            <Box key={`${i.label}-${idx}`} flexDirection="row" alignItems="center" gap={1}>
              {i.active ? <Box width={6} height={6} borderRadius="full" backgroundColor="success" /> : null}
              <Tag size="sm" selected={i.active}>{i.label}</Tag>
            </Box>
          ))}
        </Box>
      ) : null}

      {/* Footer: vouch / views / comments */}
      <Box flexDirection="row" alignItems="center" justifyContent="space-between">
        <Box flexDirection="row" alignItems="center" gap={3}>
          {/* Nobody can vouch for a work that isn't public yet — this card is
              only ever the author's own, on their Work tab. */}
          {work.awaitingVerification ? (
            <Button
              variant="outline"
              color="neutral"
              size={1}
              leading={<Icon name="edit" size="sm" color="text" />}
              onPress={onPress}
            >
              Fix &amp; publish
            </Button>
          ) : (
            <Button
              variant={vouched ? 'soft' : 'solid'}
              color={vouched ? 'success' : 'accent'}
              size={1}
              leading={<Icon name="check" size="sm" color={vouched ? 'successText' : 'onAccent'} />}
              onPress={onVouch}
            >
              {vouched ? 'Vouched' : 'Vouch'}
            </Button>
          )}
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Text variant="label" color="textMuted">{formatWorkCount(work.vouchCount)}</Text>
          </Box>
          <Pressable onPress={onComment} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Comments, ${work.commentCount}`}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Icon name="comment" size="md" color="textMuted" />
              <Text variant="label" color="textMuted">{formatWorkCount(work.commentCount)}</Text>
            </Box>
          </Pressable>
        </Box>
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Icon name="eye" size="md" color="textMuted" />
          <Text variant="label" color="textMuted">{formatWorkCount(work.viewCount)}</Text>
        </Box>
      </Box>
    </Box>
  );
}

export default WorkCard;
