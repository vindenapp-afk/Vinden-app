/**
 * EventFilterSheet — the Discover "Filter by" bottom sheet. Figma 8408:5263.
 * Tabs (Category · Event type · Price · Community) over a chip grid, with Reset / Apply.
 * Each tab is single-select because the API takes one value per param
 * (`category`, `eventType`, `priceType`, `communityId`); tapping a selected chip clears it.
 * Edits happen on a draft so Apply commits and dismissing discards.
 *
 * NOTE: the category chips shown in Figma are illustrative — the real options come from the
 * API's `EVENT_CATEGORIES` enum, which is authoritative.
 */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Box, Text, Button, Tag } from '@hatch/ui';
import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
  type EventCategory,
  type EventType,
} from '@/lib/events';

export type EventFilters = {
  category?: EventCategory;
  eventType?: EventType;
  priceType?: 'free' | 'paid';
  communityId?: string;
};

const TABS = ['Category', 'Event type', 'Price', 'Community'] as const;
type FilterTab = (typeof TABS)[number];

export function activeFilterCount(f: EventFilters): number {
  return [f.category, f.eventType, f.priceType, f.communityId].filter(Boolean).length;
}

export function EventFilterSheet({
  visible,
  value,
  communities,
  onApply,
  onClose,
}: {
  visible: boolean;
  value: EventFilters;
  communities: { id: string; name: string }[];
  onApply: (next: EventFilters) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<FilterTab>('Category');
  const [draft, setDraft] = useState<EventFilters>(value);

  // Re-seed the draft each time the sheet opens so a dismissed edit is discarded.
  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);

  /** Single-select: tapping the selected chip clears that param. */
  const pick = <K extends keyof EventFilters>(key: K, v: EventFilters[K]) =>
    setDraft((prev) => ({ ...prev, [key]: prev[key] === v ? undefined : v }));

  const count = activeFilterCount(draft);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss filters"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />

        <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6} style={{ maxHeight: '80%' }}>
          <SafeAreaView edges={['bottom']}>
            {/* Handle */}
            <Box alignItems="center" paddingTop={3} paddingBottom={2}>
              <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
            </Box>

            {/* Title + actions */}
            <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingBottom={3}>
              <Text variant="title">Filter by</Text>
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Button variant="outline" color="neutral" size={1} disabled={count === 0} onPress={() => setDraft({})}>
                  Reset
                </Button>
                <Button variant="solid" color="accent" size={1} onPress={() => onApply(draft)}>
                  {count > 0 ? `Apply (${count})` : 'Apply'}
                </Button>
              </Box>
            </Box>

            {/* Tabs */}
            <Box flexDirection="row" alignItems="center" gap={4} paddingHorizontal={4} borderBottomWidth={1} borderColor="border">
              {TABS.map((t) => {
                const active = t === tab;
                return (
                  <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                    <Box paddingVertical={3} borderBottomWidth={1} borderColor={active ? 'accent' : 'transparent'}>
                      <Text variant="label" color={active ? 'accent' : 'textMuted'}>{t}</Text>
                    </Box>
                  </Pressable>
                );
              })}
            </Box>

            {/* Options */}
            <ScrollView showsVerticalScrollIndicator={false}>
              <Box padding={4} gap={2} flexDirection="row" flexWrap="wrap" alignItems="center">
                {tab === 'Category'
                  ? EVENT_CATEGORIES.map((c) => (
                      <Tag key={c} size="md" selected={draft.category === c} onPress={() => pick('category', c)}>
                        {EVENT_CATEGORY_LABELS[c]}
                      </Tag>
                    ))
                  : null}

                {tab === 'Event type'
                  ? EVENT_TYPES.map((t) => (
                      <Tag key={t} size="md" selected={draft.eventType === t} onPress={() => pick('eventType', t)}>
                        {EVENT_TYPE_LABELS[t]}
                      </Tag>
                    ))
                  : null}

                {tab === 'Price'
                  ? (['free', 'paid'] as const).map((p) => (
                      <Tag key={p} size="md" selected={draft.priceType === p} onPress={() => pick('priceType', p)}>
                        {p === 'free' ? 'Free' : 'Paid'}
                      </Tag>
                    ))
                  : null}

                {tab === 'Community' ? (
                  communities.length > 0 ? (
                    communities.map((c) => (
                      <Tag key={c.id} size="md" selected={draft.communityId === c.id} onPress={() => pick('communityId', c.id)}>
                        {c.name}
                      </Tag>
                    ))
                  ) : (
                    <Text variant="body" color="textMuted">Join a community to filter its events.</Text>
                  )
                ) : null}
              </Box>
            </ScrollView>
          </SafeAreaView>
        </Box>
      </Box>
    </Modal>
  );
}

export default EventFilterSheet;
