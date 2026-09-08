/**
 * New Work — publish a portfolio piece. Figma "+ New Work / Work Editor / Publish" (5102:* / 8730:*).
 * Condenses the multi-step upload (Source → Details → Intent → Communities → Review) into one
 * scrollable form: title, summary, work type, description, skills, intents, links, then Publish.
 *   POST /portfolios (status 'published'). The description ships as a single `paragraph` block —
 *   the rich multi-block editor and cover upload are a follow-up.
 * Pass `?editId=` to edit an existing work: prefilled from GET /portfolios/:id and saved with
 * PATCH /portfolios/:id, which revalidates the create schema and so takes the complete object.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Box, Text, Button, Icon, IconButton, Tag, TextField, TextArea } from '@hatch/ui';
import { useTheme } from '@shopify/restyle';
import type { Theme } from '@hatch/ui';
import { useMediaUpload } from '@/lib/media';
import {
  useWorks,
  WORK_TYPES,
  WORK_TYPE_LABELS,
  WORK_INTENT_TYPES,
  WORK_INTENT_LABELS,
  isGoogleDocsUrlPublic,
  isMediumArticleUrl,
  isDribbbleShotUrl,
  isDribbbleProfileUrl,
  type CreatePortfolioBody,
  type PortfolioBlock,
  type WorkType,
  type WorkIntentType,
} from '@/lib/works';

/** Verification source doc — PDF or PPTX, mirrors the backend's `chat_document` media cap. */
const VERIFICATION_DOC_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <Box gap={3} paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border">
      {title ? <Text variant="bodyStrong">{title}</Text> : null}
      {children}
    </Box>
  );
}

export default function NewWorkScreen() {
  const theme = useTheme<Theme>();
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const isEdit = !!editId;
  const { createWork, updateWork, getWork } = useWorks();
  const { uploadDocument } = useMediaUpload();
  const [loading, setLoading] = useState(isEdit);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [workType, setWorkType] = useState<WorkType>('case_study');
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [intents, setIntents] = useState<WorkIntentType[]>([]);
  const [github, setGithub] = useState('');
  const [figma, setFigma] = useState('');
  const [youtube, setYoutube] = useState('');
  const [docsUrl, setDocsUrl] = useState('');
  const [mediumUrl, setMediumUrl] = useState('');
  const [dribbbleUrl, setDribbbleUrl] = useState('');
  const [dribbbleProfileUrl, setDribbbleProfileUrl] = useState('');
  // null = unknown/not-yet-checked (never blocks); false = confirmed private.
  const [docsUrlPrivate, setDocsUrlPrivate] = useState(false);
  const [checkingDocsUrl, setCheckingDocsUrl] = useState(false);
  const [verificationDoc, setVerificationDoc] = useState<{ mediaId: string; name: string } | null>(null);
  const [attachingDoc, setAttachingDoc] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // The server rejects a malformed Medium link with a 422, so catch it here
  // rather than letting a whole publish round-trip fail on a typo.
  const mediumUrlInvalid = mediumUrl.trim().length > 0 && !isMediumArticleUrl(mediumUrl);
  const dribbbleUrlInvalid = dribbbleUrl.trim().length > 0 && !isDribbbleShotUrl(dribbbleUrl);
  const dribbbleProfileInvalid =
    dribbbleProfileUrl.trim().length > 0 && !isDribbbleProfileUrl(dribbbleProfileUrl);
  // A shot with no profile can't be verified at all (Dribbble blocks shot
  // pages), and the server 422s on the pair — so require it here too.
  const dribbbleProfileMissing =
    dribbbleUrl.trim().length > 0 && dribbbleProfileUrl.trim().length === 0;
  const canPublish =
    title.trim().length > 0 &&
    !publishing &&
    !loading &&
    !mediumUrlInvalid &&
    !dribbbleUrlInvalid &&
    !dribbbleProfileInvalid &&
    !dribbbleProfileMissing;

  // Edit mode: PATCH /portfolios/:id revalidates the create schema, so we reload
  // the whole work and send it back complete rather than patching single fields.
  useEffect(() => {
    if (!editId) return;
    let live = true;
    getWork(String(editId))
      .then((w) => {
        if (!live) return;
        setTitle(w.title);
        setSummary(w.shortDescription ?? '');
        setDescription(w.blocks?.find((b) => (b.contentText ?? '').trim())?.contentText ?? '');
        if (w.workType) setWorkType(w.workType as WorkType);
        setSkills(w.skills ?? []);
        setIntents((w.intents ?? []).map((i) => i.intentType as WorkIntentType));
        setGithub(w.githubUrl ?? '');
        setFigma(w.figmaUrl ?? '');
        setYoutube(w.youtubeUrl ?? '');
        setDocsUrl(w.docsUrl ?? '');
        setMediumUrl(w.mediumUrl ?? '');
        setDribbbleUrl(w.dribbbleUrl ?? '');
        setDribbbleProfileUrl(w.dribbbleProfileUrl ?? '');
        // No filename comes back from the API — just a mediaId — so an existing
        // file block shows as a generic "attached" placeholder, not the real name.
        const fileBlock = w.blocks?.find((b) => b.blockType === 'file' && b.mediaId);
        if (fileBlock?.mediaId) setVerificationDoc({ mediaId: fileBlock.mediaId, name: 'Attached document' });
      })
      .catch((e: any) => Alert.alert('Could not load work', e?.message ?? 'Please try again.'))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [editId, getWork]);

  const addSkill = () => {
    const s = skillInput.trim().toLowerCase();
    if (s && !skills.includes(s) && skills.length < 10) setSkills((p) => [...p, s]);
    setSkillInput('');
  };
  const toggleIntent = (t: WorkIntentType) => setIntents((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  const onDocsUrlChange = (v: string) => {
    setDocsUrl(v);
    if (docsUrlPrivate) setDocsUrlPrivate(false); // stale result — re-check on next blur
  };

  const checkDocsUrl = async () => {
    const v = docsUrl.trim();
    if (!v) return;
    setCheckingDocsUrl(true);
    try {
      const isPublic = await isGoogleDocsUrlPublic(v);
      setDocsUrlPrivate(isPublic === false);
    } finally {
      setCheckingDocsUrl(false);
    }
  };

  const pickVerificationDoc = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: VERIFICATION_DOC_MIME_TYPES,
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const file = res.assets[0];
    setAttachingDoc(true);
    try {
      const mediaId = await uploadDocument(
        { uri: file.uri, mimeType: file.mimeType, size: file.size },
        'chat_document',
      );
      setVerificationDoc({ mediaId, name: file.name ?? 'Document' });
    } catch (e: any) {
      Alert.alert('Could not attach document', e?.message ?? 'Please try a PDF or PPTX under 50 MB.');
    } finally {
      setAttachingDoc(false);
    }
  };

  const publish = async () => {
    if (!canPublish) return;
    // Quick exit — re-check right before publish (the blur check could be stale
    // or skipped) rather than letting the user wait on a publish that's certain
    // to have an unreachable verification source.
    if (docsUrl.trim()) {
      const isPublic = await isGoogleDocsUrlPublic(docsUrl.trim());
      if (isPublic === false) {
        setDocsUrlPrivate(true);
        Alert.alert(
          'Doc is private',
          'This Google Docs/Slides link isn’t publicly accessible. Set sharing to "Anyone with the link can view", or remove the link, then try again.',
        );
        return;
      }
    }
    setPublishing(true);
    try {
      // The body copy and the verification source file both live in the block
      // set, not on the portfolio row — without this either is silently dropped
      // on publish (PATCH replaces the whole ordered set atomically).
      const blocks: PortfolioBlock[] = [];
      if (description.trim()) blocks.push({ ordinal: 0, blockType: 'paragraph', contentText: description.trim() });
      if (verificationDoc) blocks.push({ ordinal: blocks.length, blockType: 'file', mediaId: verificationDoc.mediaId });

      const body: CreatePortfolioBody = {
        title: title.trim(),
        workType,
        visibility: 'everyone',
        status: 'published',
        selfProject: true,
        ...(summary.trim() ? { shortDescription: summary.trim().slice(0, 100) } : {}),
        ...(github.trim() ? { githubUrl: github.trim() } : {}),
        ...(figma.trim() ? { figmaUrl: figma.trim() } : {}),
        ...(youtube.trim() ? { youtubeUrl: youtube.trim() } : {}),
        ...(docsUrl.trim() ? { docsUrl: docsUrl.trim() } : {}),
        ...(mediumUrl.trim() ? { mediumUrl: mediumUrl.trim() } : {}),
        ...(dribbbleUrl.trim() ? { dribbbleUrl: dribbbleUrl.trim() } : {}),
        ...(dribbbleProfileUrl.trim() ? { dribbbleProfileUrl: dribbbleProfileUrl.trim() } : {}),
        ...(skills.length ? { skills } : {}),
        ...(intents.length ? { intents: intents.map((intentType) => ({ intentType })) } : {}),
        ...(blocks.length ? { blocks } : {}),
      };
      if (isEdit) await updateWork(String(editId), body);
      else await createWork(body);
      router.back();
      // Publishing submits the work for verification rather than making it
      // public: it stays visible to its author alone until the report passes.
      setTimeout(
        () =>
          Alert.alert(
            isEdit ? 'Saved' : 'Submitted for verification',
            isEdit
              ? 'If this work isn’t published yet, we’ll re-check it now.'
              : 'We’re verifying your work. Only you can see it until it passes — we’ll notify you when it goes live.',
          ),
        200,
      );
    } catch (e: any) {
      Alert.alert(isEdit ? 'Could not save' : 'Could not publish', e?.message ?? 'Please try again.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">{isEdit ? 'Edit Work' : 'New Work'}</Text>
          <Box paddingRight={2}>
            <Button variant="solid" color="accent" size={2} disabled={!canPublish} loading={publishing} onPress={publish}>{isEdit ? 'Save' : 'Publish'}</Button>
          </Box>
        </Box>

        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Section>
            <TextField label="Title" placeholder="Name your work" value={title} onChangeText={setTitle} maxLength={50} accessibilityLabel="Work title" />
            <TextField label="Summary" placeholder="One line about it (optional)" value={summary} onChangeText={setSummary} maxLength={100} helperText={`${summary.length}/100`} accessibilityLabel="Summary" />
            <TextArea label="Description" placeholder="Describe what you built, your role, and the outcome" value={description} onChangeText={setDescription} accessibilityLabel="Description" />
          </Section>

          <Section title="Work type">
            <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
              {WORK_TYPES.map((t) => (
                <Tag key={t} size="md" selected={workType === t} onPress={() => setWorkType(t)}>{WORK_TYPE_LABELS[t]}</Tag>
              ))}
            </Box>
          </Section>

          <Section title="Skills">
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Box flex={1} flexDirection="row" alignItems="center" gap={2} backgroundColor="surfaceHover" borderRadius="full" paddingHorizontal={3} style={{ height: 40 }}>
                <TextInput
                  placeholder="Add a skill (e.g., React)"
                  placeholderTextColor={theme.colors.textSubtle}
                  value={skillInput}
                  onChangeText={setSkillInput}
                  onSubmitEditing={addSkill}
                  returnKeyType="done"
                  autoCapitalize="none"
                  accessibilityLabel="Add skill"
                  style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
                />
              </Box>
              <Button variant="soft" color="accent" size={2} disabled={!skillInput.trim() || skills.length >= 10} onPress={addSkill}>Add</Button>
            </Box>
            {skills.length > 0 ? (
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                {skills.map((s) => (
                  <Tag key={s} size="md" selected onPress={() => setSkills((p) => p.filter((x) => x !== s))}>{`${s}  ✕`}</Tag>
                ))}
              </Box>
            ) : null}
          </Section>

          <Section title="Intent">
            <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
              {WORK_INTENT_TYPES.map((t) => (
                <Tag key={t} size="md" selected={intents.includes(t)} onPress={() => toggleIntent(t)}>{WORK_INTENT_LABELS[t]}</Tag>
              ))}
            </Box>
          </Section>

          <Section title="Links">
            <TextField label="GitHub" placeholder="https://github.com/… (optional)" value={github} onChangeText={setGithub} autoCapitalize="none" keyboardType="url" accessibilityLabel="GitHub link" />
            <TextField label="Figma" placeholder="https://figma.com/… (optional)" value={figma} onChangeText={setFigma} autoCapitalize="none" keyboardType="url" accessibilityLabel="Figma link" />
            <TextField label="YouTube" placeholder="https://youtube.com/… (optional)" value={youtube} onChangeText={setYoutube} autoCapitalize="none" keyboardType="url" accessibilityLabel="YouTube link" />
            <TextField
              label="Google Docs / Slides"
              placeholder="https://docs.google.com/… (optional)"
              value={docsUrl}
              onChangeText={onDocsUrlChange}
              onBlur={checkDocsUrl}
              autoCapitalize="none"
              keyboardType="url"
              accessibilityLabel="Google Docs or Slides link"
              errorText={docsUrlPrivate ? 'This doc is private — set sharing to "Anyone with the link".' : undefined}
              helperText={checkingDocsUrl ? 'Checking access…' : undefined}
            />
            {/* Medium articles are a first-class verification source: the
                pipeline reads the byline, @handle, tags and body to score the
                piece. Only medium.com links — a Medium publication on a custom
                domain is a different kind of source. */}
            <TextField
              label="Medium article"
              placeholder="https://medium.com/@you/your-post (optional)"
              value={mediumUrl}
              onChangeText={setMediumUrl}
              autoCapitalize="none"
              keyboardType="url"
              accessibilityLabel="Medium article link"
              errorText={
                mediumUrlInvalid
                  ? 'Use a medium.com article link, e.g. medium.com/@you/your-post or you.medium.com/your-post.'
                  : undefined
              }
              helperText={
                mediumUrlInvalid
                  ? undefined
                  : 'Verifiable: we read the byline, tags and article text. Member-only stories only expose a preview.'
              }
            />
            {/* Dribbble takes TWO links on purpose. Dribbble blocks automated
                reads of shot pages, so we confirm a shot is yours by finding it
                in your own profile's shot grid — which needs the profile too. */}
            <TextField
              label="Dribbble shot"
              placeholder="https://dribbble.com/shots/1234567-My-Design (optional)"
              value={dribbbleUrl}
              onChangeText={setDribbbleUrl}
              autoCapitalize="none"
              keyboardType="url"
              accessibilityLabel="Dribbble shot link"
              errorText={
                dribbbleUrlInvalid
                  ? 'Use the link to the shot itself, e.g. dribbble.com/shots/1234567-My-Design.'
                  : undefined
              }
            />
            <TextField
              label="Dribbble profile"
              placeholder="https://dribbble.com/yourhandle"
              value={dribbbleProfileUrl}
              onChangeText={setDribbbleProfileUrl}
              autoCapitalize="none"
              keyboardType="url"
              accessibilityLabel="Dribbble profile link"
              errorText={
                dribbbleProfileInvalid
                  ? 'Use your profile link, e.g. dribbble.com/yourhandle.'
                  : dribbbleProfileMissing
                    ? 'Add your profile link too — it’s what proves the shot is yours.'
                    : undefined
              }
              helperText={
                dribbbleProfileInvalid || dribbbleProfileMissing
                  ? undefined
                  : 'Needed with a shot link: we verify the shot by finding it on your profile.'
              }
            />
          </Section>

          <Section title="Verification document">
            <Text variant="caption" color="textMuted">
              Attach a PDF or PPTX (e.g. a report or deck) as evidence for skill verification.
            </Text>
            {verificationDoc ? (
              <Box flexDirection="row" alignItems="center" justifyContent="space-between" backgroundColor="surfaceHover" borderRadius={4} paddingHorizontal={3} paddingVertical={3}>
                <Box flexDirection="row" alignItems="center" gap={2} flex={1}>
                  <Icon name="upload" size="sm" color="textMuted" />
                  <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>{verificationDoc.name}</Text>
                </Box>
                <Pressable onPress={() => setVerificationDoc(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove document">
                  <Icon name="close" size="sm" color="textMuted" />
                </Pressable>
              </Box>
            ) : (
              <Button variant="soft" color="accent" size={2} loading={attachingDoc} onPress={pickVerificationDoc}>
                Attach PDF or PPTX
              </Button>
            )}
          </Section>

          <Box padding={4} gap={2}>
            <Text variant="caption" color="textMuted">
              Work is verified before it goes public. Until it passes, only you can see it — so give
              it a GitHub repo, a Medium article, a Dribbble shot, a public Docs/Slides link, or a
              PDF/PPTX to check against.
            </Text>
            <Button variant="solid" color="accent" size={3} disabled={!canPublish} loading={publishing} onPress={publish}>Publish Work</Button>
          </Box>
          <Box height={24} />
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
