/**
 * Create a new job listing under a company. Requires admin role.
 *   POST /companies/:id/jobs → { jobId }
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag, TextField, TextArea } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useApiClient } from '@/lib/api';
import {
  useCompany,
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type CreateJobBody,
} from '@/lib/company';

type EmploymentType = CreateJobBody['employmentType'];
type WorkMode = CreateJobBody['workMode'];

export default function CompanyJobNewScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ companyId: string }>();
  const companyId = String(params.companyId);
  const { createJob } = useCompany();
  const { get } = useApiClient();
  const [hiringContactId, setHiringContactId] = useState<string | null>(null);

  useEffect(() => {
    get('/auth/me')
      .then((res: any) => setHiringContactId(res?.user?.id ?? null))
      .catch(() => {});
  }, [get]);

  const [roleTitle, setRoleTitle] = useState('');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('full_time');
  const [workMode, setWorkMode] = useState<WorkMode>('remote');
  const [description, setDescription] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [skillDraft, setSkillDraft] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [locationDraft, setLocationDraft] = useState('');
  const [locations, setLocations] = useState<string[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [saving, setSaving] = useState(false);

  const addSkill = useCallback(() => {
    const s = skillDraft.trim();
    if (s && !skills.includes(s) && skills.length < 20) {
      setSkills((p) => [...p, s]);
      setSkillDraft('');
    }
  }, [skillDraft, skills]);

  const addLocation = useCallback(() => {
    const l = locationDraft.trim();
    if (l && !locations.includes(l) && locations.length < 5) {
      setLocations((p) => [...p, l]);
      setLocationDraft('');
    }
  }, [locationDraft, locations]);

  const submit = async (status: 'draft' | 'active') => {
    if (!roleTitle.trim()) {
      Alert.alert('Missing title', 'Please enter a role title.');
      return;
    }
    if (skills.length === 0) {
      Alert.alert('Missing skills', 'Add at least one required skill.');
      return;
    }
    if (!hiringContactId) {
      Alert.alert('Loading', 'Please wait a moment and try again.');
      return;
    }
    setSaving(true);
    try {
      const body: CreateJobBody = {
        roleTitle: roleTitle.trim(),
        employmentType,
        workMode,
        description: description.trim() || undefined,
        hiringContactId,
        skills,
        locations: locations.length > 0 ? locations : undefined,
        urgency: urgent ? 'hiring_urgently' : 'none',
        status,
      };
      const min = parseInt(salaryMin, 10);
      const max = parseInt(salaryMax, 10);
      if (!isNaN(min) && min > 0) body.salaryMin = min;
      if (!isNaN(max) && max > 0) body.salaryMax = max;

      await createJob(companyId, body);
      Alert.alert('Job created', status === 'active' ? 'Your job is now live.' : 'Saved as draft.');
      router.back();
    } catch (e: any) {
      Alert.alert('Could not create job', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const canSave = roleTitle.trim().length > 0 && skills.length > 0 && !saving;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Cancel" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Post a Job</Text>
          <Box width={36} />
        </Box>

        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} showsVerticalScrollIndicator={false}>
          <TextField
            label="Role title"
            placeholder="e.g. Senior Product Designer"
            value={roleTitle}
            onChangeText={setRoleTitle}
            maxLength={120}
            accessibilityLabel="Role title"
          />

          {/* Employment type */}
          <Box gap={2}>
            <Text variant="label">Employment type</Text>
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {EMPLOYMENT_TYPES.map((t) => (
                <Tag key={t.key} size="md" selected={employmentType === t.key} onPress={() => setEmploymentType(t.key)}>
                  {t.label}
                </Tag>
              ))}
            </Box>
          </Box>

          {/* Work mode */}
          <Box gap={2}>
            <Text variant="label">Work mode</Text>
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {WORK_MODES.map((m) => (
                <Tag key={m.key} size="md" selected={workMode === m.key} onPress={() => setWorkMode(m.key)}>
                  {m.label}
                </Tag>
              ))}
            </Box>
          </Box>

          <TextArea
            label="Description"
            placeholder="Responsibilities, requirements, perks…"
            value={description}
            onChangeText={setDescription}
            maxLength={10000}
            accessibilityLabel="Job description"
          />

          {/* Salary */}
          <Box gap={2}>
            <Text variant="label">Salary range (annual, INR)</Text>
            <Box flexDirection="row" gap={3}>
              <Box flex={1}>
                <TextField label="Min" placeholder="e.g. 1200000" value={salaryMin} onChangeText={setSalaryMin} keyboardType="number-pad" accessibilityLabel="Minimum salary" />
              </Box>
              <Box flex={1}>
                <TextField label="Max" placeholder="e.g. 1800000" value={salaryMax} onChangeText={setSalaryMax} keyboardType="number-pad" accessibilityLabel="Maximum salary" />
              </Box>
            </Box>
          </Box>

          {/* Skills */}
          <Box gap={2}>
            <Text variant="label">Required skills (1–20)</Text>
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Box flex={1}>
                <TextField
                  placeholder="e.g. React"
                  value={skillDraft}
                  onChangeText={setSkillDraft}
                  maxLength={60}
                  onSubmitEditing={addSkill}
                  accessibilityLabel="Add skill"
                />
              </Box>
              <Button variant="soft" color="accent" size={1} onPress={addSkill} disabled={!skillDraft.trim()}>Add</Button>
            </Box>
            {skills.length > 0 ? (
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {skills.map((s) => (
                  <Tag key={s} size="sm" onPress={() => setSkills((p) => p.filter((x) => x !== s))} selected>
                    {`${s} ✕`}
                  </Tag>
                ))}
              </Box>
            ) : null}
          </Box>

          {/* Locations */}
          <Box gap={2}>
            <Text variant="label">Locations (optional)</Text>
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Box flex={1}>
                <TextField
                  placeholder="e.g. Bengaluru, India"
                  value={locationDraft}
                  onChangeText={setLocationDraft}
                  maxLength={120}
                  onSubmitEditing={addLocation}
                  accessibilityLabel="Add location"
                />
              </Box>
              <Button variant="soft" color="accent" size={1} onPress={addLocation} disabled={!locationDraft.trim()}>Add</Button>
            </Box>
            {locations.length > 0 ? (
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {locations.map((l) => (
                  <Tag key={l} size="sm" onPress={() => setLocations((p) => p.filter((x) => x !== l))} selected>
                    {`${l} ✕`}
                  </Tag>
                ))}
              </Box>
            ) : null}
          </Box>

          {/* Urgency */}
          <Tag size="md" selected={urgent} onPress={() => setUrgent((u) => !u)}>
            {urgent ? '🔥 Hiring urgently' : 'Hiring urgently?'}
          </Tag>

          {/* Actions */}
          <Box gap={3} paddingTop={2}>
            <Button variant="solid" color="accent" size={3} disabled={!canSave} onPress={() => submit('active')}>
              {saving ? 'Publishing…' : 'Publish Job'}
            </Button>
            <Button variant="soft" color="neutral" size={3} disabled={!canSave} onPress={() => submit('draft')}>
              Save as Draft
            </Button>
          </Box>
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
