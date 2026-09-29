import { ScrollView } from 'react-native'
import { Box, Text, Button, TextField, TextArea, Select, RadioGroup, Tag, SegmentedControl } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StepProgress } from '../../components/StepProgress'
import { ROLE_FORMS, type FormField } from '../../data/roleForms'
import type { RoleId } from '../../data/onboardingData'

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: unknown
  onChange: (v: unknown) => void
}) {
  switch (field.type) {
    case 'text':
    case 'search':
    case 'location':
      return (
        <TextField
          size={3}
          placeholder={field.placeholder}
          value={(value as string) || ''}
          onChangeText={onChange}
        />
      )
    case 'textarea':
      return (
        <TextArea
          size={3}
          placeholder={field.placeholder}
          value={(value as string) || ''}
          onChangeText={onChange}
        />
      )
    case 'select':
      return (
        <Select
          size={3}
          placeholder={field.placeholder}
          value={value as string | undefined}
          onValueChange={onChange}
          options={(field.options || []).map((o) => ({ value: o, label: o }))}
        />
      )
    case 'radio':
      return (
        <RadioGroup
          value={(value as string) || ''}
          onChange={onChange}
          options={(field.options || []).map((o) => ({ value: o, label: o }))}
        />
      )
    case 'chips':
      return (
        <Box flexDirection="row" flexWrap="wrap" gap={2}>
          {(field.options || []).map((opt) => {
            const arr = Array.isArray(value) ? (value as string[]) : []
            const selected = arr.includes(opt)
            return (
              <Tag
                key={opt}
                selected={selected}
                onPress={() => onChange(selected ? arr.filter((v) => v !== opt) : [...arr, opt])}
              >
                {opt}
              </Tag>
            )
          })}
        </Box>
      )
    default:
      return null
  }
}

export default function RoleDetailsStep({
  role,
  values,
  setValues,
  onBack,
  onNext,
  total,
  current,
}: {
  role: RoleId
  values: Record<string, unknown>
  setValues: (v: Record<string, unknown>) => void
  onBack?: () => void
  onNext: () => void
  total: number
  current: number
}) {
  const config = ROLE_FORMS[role]
  const segKey = config.segmented?.id ?? 'eduLevel'
  const level = (values[segKey] as string) ?? config.segmented?.options[0]
  const setLevel = (v: string) => setValues({ ...values, [segKey]: v })

  const update = (id: string, val: unknown) => setValues({ ...values, [id]: val })

  return (
    <Box flex={1} backgroundColor="bg">
      <ScreenHeader title="" onBack={onBack} onSkip={onNext} />
      <StepProgress total={total} current={current} />
      <Box paddingHorizontal={5} marginBottom={4} gap={1}>
        <Text variant="heading">{config.title}</Text>
        <Text variant="body" color="textMuted">{config.subtitle}</Text>
      </Box>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 16, flexGrow: 1 }}>
        {config.segmented && (
          <SegmentedControl
            value={level as string}
            onChange={setLevel}
            options={config.segmented.options.map((o) => ({ value: o, label: o }))}
          />
        )}

        {config.fields.map((field, i) => {
          if ('row' in field) {
            return (
              <Box flexDirection="row" gap={3} key={i}>
                {field.row.map((f) => (
                  <Box flex={1} gap={1} key={f.id}>
                    <Text variant="label">{f.label}</Text>
                    <FieldControl field={f} value={values[f.id]} onChange={(v) => update(f.id, v)} />
                  </Box>
                ))}
              </Box>
            )
          }
          return (
            <Box gap={1} key={field.id}>
              <Text variant="label">{field.label}</Text>
              <FieldControl field={field} value={values[field.id]} onChange={(v) => update(field.id, v)} />
            </Box>
          )
        })}
      </ScrollView>

      <Box paddingHorizontal={5} paddingBottom={5} paddingTop={4}>
        <Button size={4} onPress={onNext}>
          Continue
        </Button>
      </Box>
    </Box>
  )
}
