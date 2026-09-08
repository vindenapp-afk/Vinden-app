/**
 * Hatch UI — component gallery.
 * A presentation-quality showcase of every component in @hatch/ui, grouped by
 * purpose, theme-aware (toggle light/dark), and built entirely from the design
 * system's own components + tokens.
 * Run: npm install && npm start  (then press i / a, or w for web)
 */
import React, { useState } from 'react';
import { SafeAreaView, ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  HatchProvider, Box, Text, Button, IconButton, TextField, TextArea, Badge,
  Checkbox, Radio, Switch, SegmentedControl, Tag, Progress, Spinner, Icon,
  Card, PostCard, Callout, DataList, Blockquote, Code, AspectRatio,
  Dialog, AlertDialog, Popover, HoverCard, DropdownMenu, ContextMenu, Tabs,
  RadioGroup, CheckboxGroup, Select, RadioCards, CheckboxCards, Table, TableRow, TableCell,
  type IconName,
} from './src';

function Gallery() {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  return (
    <HatchProvider mode={mode}>
      <Inner mode={mode} onToggle={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))} />
    </HatchProvider>
  );
}

/** A labelled group: heading + caption + a surface card holding the examples. */
function Section({ title, caption, children }: { title: string; caption?: string; children: React.ReactNode }) {
  return (
    <Box gap={3}>
      <Box gap={0.5}>
        <Text variant="title">{title}</Text>
        {caption ? <Text variant="caption" color="textMuted">{caption}</Text> : null}
      </Box>
      <Card variant="surface" size={2}>
        <Box gap={4}>{children}</Box>
      </Card>
    </Box>
  );
}

/** A row that wraps its children with consistent spacing. */
function Row({ children }: { children: React.ReactNode }) {
  return (
    <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap={2}>
      {children}
    </Box>
  );
}

const GALLERY_ICONS: IconName[] = [
  'heart', 'comment', 'share', 'send', 'search', 'bell', 'bookmark', 'calendar',
  'camera', 'edit', 'trash', 'settings', 'user', 'home', 'mail', 'lock',
  'eye', 'tag', 'location', 'image', 'mic', 'plus', 'check', 'more',
];

function Inner({ mode, onToggle }: { mode: 'light' | 'dark'; onToggle: () => void }) {
  const [checked, setChecked] = useState(true);
  const [radioValue, setRadioValue] = useState<'a' | 'b'>('a');
  const [switchOn, setSwitchOn] = useState(true);
  const [segment, setSegment] = useState('posts');
  const [tab, setTab] = useState('profile');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [hoverCardOpen, setHoverCardOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [radioGroupValue, setRadioGroupValue] = useState('a');
  const [checkboxGroupValue, setCheckboxGroupValue] = useState<string[]>(['a']);
  const [selectValue, setSelectValue] = useState<string | undefined>(undefined);
  const [radioCardValue, setRadioCardValue] = useState('starter');
  const [checkboxCardValue, setCheckboxCardValue] = useState<string[]>(['email']);

  return (
    <Box flex={1} backgroundColor="bg">
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <SafeAreaView style={{ flex: 1 }}>
        {/* Header */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={4}
          paddingVertical={3}
          borderBottomWidth={1}
          borderColor="border"
          backgroundColor="bg"
        >
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Box width={28} height={28} borderRadius={2} backgroundColor="accent" alignItems="center" justifyContent="center">
              <Text variant="label" style={{ color: '#ffffff' }}>H</Text>
            </Box>
            <Text variant="title" color="accent">Hatch UI</Text>
          </Box>
          <Button size={1} variant="soft" color="neutral" onPress={onToggle}>
            {mode === 'light' ? 'Dark mode' : 'Light mode'}
          </Button>
        </Box>

        <ScrollView contentContainerStyle={{ alignItems: 'center', paddingVertical: 24 }}>
          <Box width="100%" maxWidth={760} paddingHorizontal={4} gap={6}>

            {/* Hero */}
            <Box gap={3} paddingVertical={2}>
              <Text variant="display">Component gallery</Text>
              <Text variant="body" color="textMuted">
                The Hatch design system — every component, built from the real Figma tokens.
                Toggle the theme above to preview light and dark.
              </Text>
              <Row>
                <Badge color="accent" variant="soft">@hatch/ui v0.1.0</Badge>
                <Badge color="success" variant="soft">verify green</Badge>
                <Badge color="neutral" variant="soft">Expo · RN · Restyle</Badge>
              </Row>
            </Box>

            {/* Buttons */}
            <Section title="Buttons" caption="5 variants × 5 colors × 4 sizes, plus loading + disabled states.">
              <Row>
                <Button variant="solid">Solid</Button>
                <Button variant="soft">Soft</Button>
                <Button variant="surface">Surface</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
              </Row>
              <Row>
                <Button color="accent">Accent</Button>
                <Button color="neutral">Neutral</Button>
                <Button color="error">Error</Button>
                <Button color="success">Success</Button>
                <Button color="warning">Warning</Button>
              </Row>
              <Row>
                <Button size={1}>Small</Button>
                <Button size={2}>Medium</Button>
                <Button size={3}>Large</Button>
                <Button loading>Loading</Button>
                <Button disabled>Disabled</Button>
              </Row>
              <Row>
                <IconButton name="heart" accessibilityLabel="Like" />
                <IconButton name="bookmark" accessibilityLabel="Save" variant="soft" color="accent" />
                <IconButton name="share" accessibilityLabel="Share" variant="outline" />
                <IconButton name="more" accessibilityLabel="More" />
              </Row>
            </Section>

            {/* Inputs */}
            <Section title="Inputs" caption="Text field, text area, and select — with focus, error, and disabled states.">
              <TextField label="Email" placeholder="you@hatch.app" helperText="We never share it." />
              <TextField label="Handle" placeholder="@handle" errorText="That handle is taken." />
              <TextArea label="Bio" placeholder="Tell us about yourself" size={2} />
              <Select
                label="Visibility"
                placeholder="Choose who can see this"
                options={[{ value: 'public', label: 'Public' }, { value: 'followers', label: 'Followers only' }, { value: 'private', label: 'Only me' }]}
                value={selectValue}
                onValueChange={setSelectValue}
              />
            </Section>

            {/* Selection */}
            <Section title="Selection" caption="Checkbox, radio, switch, segmented control, and grouped variants.">
              <Row>
                <Box flexDirection="row" alignItems="center" gap={1}>
                  <Checkbox checked={checked} onValueChange={setChecked} accessibilityLabel="Subscribe" />
                  <Text variant="body">Subscribe</Text>
                </Box>
                <Box flexDirection="row" alignItems="center" gap={1}>
                  <Radio selected={radioValue === 'a'} onSelect={() => setRadioValue('a')} accessibilityLabel="A" />
                  <Text variant="body">Option A</Text>
                </Box>
                <Box flexDirection="row" alignItems="center" gap={1}>
                  <Radio selected={radioValue === 'b'} onSelect={() => setRadioValue('b')} accessibilityLabel="B" />
                  <Text variant="body">Option B</Text>
                </Box>
                <Switch checked={switchOn} onValueChange={setSwitchOn} accessibilityLabel="Notifications" />
              </Row>
              <SegmentedControl
                options={[{ value: 'all', label: 'All' }, { value: 'posts', label: 'Posts' }, { value: 'events', label: 'Events' }]}
                value={segment}
                onChange={setSegment}
              />
              <RadioGroup
                options={[{ value: 'a', label: 'Weekly digest' }, { value: 'b', label: 'Daily digest' }, { value: 'c', label: 'Off' }]}
                value={radioGroupValue}
                onChange={setRadioGroupValue}
              />
              <CheckboxGroup
                options={[{ value: 'a', label: 'Comments' }, { value: 'b', label: 'Mentions' }, { value: 'c', label: 'New followers' }]}
                value={checkboxGroupValue}
                onChange={setCheckboxGroupValue}
              />
            </Section>

            {/* Selection cards */}
            <Section title="Selection cards" caption="Card-style single- and multi-select with descriptions.">
              <RadioCards
                value={radioCardValue}
                onChange={setRadioCardValue}
                options={[
                  { value: 'starter', label: 'Starter', description: 'For individuals' },
                  { value: 'team', label: 'Team', description: 'For small teams' },
                ]}
              />
              <CheckboxCards
                value={checkboxCardValue}
                onChange={setCheckboxCardValue}
                options={[
                  { value: 'email', label: 'Email', description: 'Get notified by email' },
                  { value: 'push', label: 'Push', description: 'Get notified on your device' },
                ]}
              />
            </Section>

            {/* Status & feedback */}
            <Section title="Status & feedback" caption="Badges, callouts, progress, and spinners.">
              <Row>
                <Badge color="accent">New</Badge>
                <Badge color="success">Verified</Badge>
                <Badge color="error" variant="solid">3</Badge>
                <Badge color="warning" variant="surface">Pending</Badge>
                <Badge>Draft</Badge>
              </Row>
              <Callout icon="check" color="success" variant="soft">Your changes were saved.</Callout>
              <Callout icon="bell" color="warning" variant="soft">Your trial ends in 3 days.</Callout>
              <Box gap={2}>
                <Progress value={62} />
                <Progress indeterminate />
              </Box>
              <Row>
                <Spinner size={1} />
                <Spinner size={2} />
                <Spinner size={3} />
              </Row>
            </Section>

            {/* Overlays */}
            <Section title="Overlays" caption="Dialog, alert dialog, popover, dropdown, and long-press menus.">
              <Row>
                <Button variant="soft" onPress={() => setDialogOpen(true)}>Open dialog</Button>
                <Button variant="soft" color="error" onPress={() => setAlertOpen(true)}>Delete…</Button>
                <Popover
                  trigger={<Button variant="outline">Popover</Button>}
                  visible={popoverOpen}
                  onOpenChange={setPopoverOpen}
                >
                  <Text variant="body">Popover content — tap outside to dismiss.</Text>
                </Popover>
                <HoverCard
                  trigger={<Button variant="outline">Long-press</Button>}
                  visible={hoverCardOpen}
                  onOpenChange={setHoverCardOpen}
                >
                  <Text variant="caption" color="textMuted">Preview content.</Text>
                </HoverCard>
                <DropdownMenu
                  trigger={<Button variant="outline">Dropdown</Button>}
                  options={[
                    { value: 'edit', label: 'Edit', icon: 'edit' },
                    { value: 'share', label: 'Share', icon: 'share' },
                    { value: 'delete', label: 'Delete', icon: 'trash', color: 'error' },
                  ]}
                  onSelect={() => {}}
                  visible={dropdownOpen}
                  onOpenChange={setDropdownOpen}
                />
              </Row>
              <ContextMenu
                trigger={<Card size={1}><Text variant="body" color="textMuted">Long-press this card for a context menu</Text></Card>}
                options={[{ value: 'pin', label: 'Pin', icon: 'bookmark' }, { value: 'report', label: 'Report', icon: 'bell', color: 'error' }]}
                onSelect={() => {}}
                visible={contextOpen}
                onOpenChange={setContextOpen}
              />

              <Dialog visible={dialogOpen} onRequestClose={() => setDialogOpen(false)} accessibilityLabel="Example dialog">
                <Box gap={3}>
                  <Text variant="heading">Dialog</Text>
                  <Text variant="body" color="textMuted">A centered modal panel. Tap the backdrop to dismiss.</Text>
                  <Button onPress={() => setDialogOpen(false)}>Close</Button>
                </Box>
              </Dialog>
              <AlertDialog
                visible={alertOpen}
                onRequestClose={() => setAlertOpen(false)}
                title="Delete post?"
                description="This can't be undone."
                actionLabel="Delete"
                onAction={() => setAlertOpen(false)}
                destructive
              />
            </Section>

            {/* Navigation & data */}
            <Section title="Navigation & data" caption="Tabs, data lists, and tables.">
              <Tabs
                options={[{ value: 'profile', label: 'Profile' }, { value: 'activity', label: 'Activity' }, { value: 'settings', label: 'Settings' }]}
                value={tab}
                onChange={setTab}
              />
              <DataList
                items={[
                  { label: 'Joined', value: 'March 2024' },
                  { label: 'Posts', value: '128' },
                  { label: 'Location', value: 'Remote' },
                ]}
              />
              <Table>
                <TableRow header>
                  <TableCell header>Name</TableCell>
                  <TableCell header justify="end">Posts</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Aisha Rahman</TableCell>
                  <TableCell justify="end">128</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Jordan Lee</TableCell>
                  <TableCell justify="end">42</TableCell>
                </TableRow>
              </Table>
            </Section>

            {/* Typography */}
            <Section title="Typography" caption="The Graphik type ramp, plus blockquote and inline code.">
              <Box gap={1}>
                <Text variant="display">Display</Text>
                <Text variant="heading">Heading</Text>
                <Text variant="title">Title</Text>
                <Text variant="body">Body — the default reading size.</Text>
                <Text variant="label">Label</Text>
                <Text variant="caption">Caption · smallest</Text>
              </Box>
              <Blockquote>Small, consistent steps compound into something real.</Blockquote>
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                <Text variant="body">Run</Text>
                <Code>npm run verify</Code>
                <Text variant="body">before every commit.</Text>
              </Box>
            </Section>

            {/* Icons */}
            <Section title="Icons" caption="A sample of the icon set (mapped to the real Hatch icon library).">
              <Box flexDirection="row" flexWrap="wrap" gap={4}>
                {GALLERY_ICONS.map((name) => (
                  <Box key={name} alignItems="center" gap={1} width={56}>
                    <Icon name={name} color="text" />
                    <Text variant="caption" color="textMuted" numberOfLines={1}>{name}</Text>
                  </Box>
                ))}
              </Box>
            </Section>

            {/* Media */}
            <Section title="Media" caption="Aspect-ratio wrapper for images and video.">
              <AspectRatio ratio={16 / 9}>
                <Box flex={1} backgroundColor="surfaceActive" alignItems="center" justifyContent="center">
                  <Text variant="caption" color="textMuted">16:9</Text>
                </Box>
              </AspectRatio>
            </Section>

            {/* Feed (composition example) */}
            <Section title="Feed" caption="A real screen composed from PostCard — loading, populated, and no-image states.">
              <PostCard loading author={{ name: '' }} timeAgo="" body="" />
              <PostCard
                author={{ name: 'Aisha Rahman' }}
                timeAgo="2h ago"
                body="Planted something small today and it actually sprouted. Little wins. 🌱"
                likes={128}
                comments={12}
              />
              <PostCard
                author={{ name: 'Jordan Lee' }}
                timeAgo="5h ago"
                body="A text-only post to prove the no-media state wraps cleanly across multiple lines without breaking the layout."
                likes={4}
              />
            </Section>

            <Box alignItems="center" paddingVertical={4}>
              <Text variant="caption" color="textSubtle">Hatch design system · @hatch/ui · built from Figma</Text>
            </Box>
          </Box>
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}

export default Gallery;
