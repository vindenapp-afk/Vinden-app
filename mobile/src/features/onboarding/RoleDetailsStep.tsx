import { Pressable, TextInput, View } from 'react-native'
import { Text } from '@hatch/ui'
import { OnbScreen, Field, Chip, ChipWrap, SelectPill, RadioRow, SearchGlyph, PinGlyph, ONB } from './onbUi'
import { PillField } from '../auth/PillField'
import { ROLE_FORMS, type FormField } from '../../data/roleForms'
import type { RoleId } from '../../data/onboardingData'

function FieldControl({ field, value, onChange }: { field: FormField; value: unknown; onChange: (v: unknown) => void }) {
  switch (field.type) {
    case 'text':
      return <PillField placeholder={field.placeholder} accessibilityLabel={field.label} value={(value as string) || ''} onChangeText={onChange} autoCapitalize="none" />
    case 'search':
      return (
        <PillField
          placeholder={field.placeholder}
          accessibilityLabel={field.label}
          value={(value as string) || ''}
          onChangeText={onChange}
          leading={<SearchGlyph />}
        />
      )
    case 'location':
      return (
        <PillField
          placeholder={field.placeholder}
          accessibilityLabel={field.label}
          value={(value as string) || ''}
          onChangeText={onChange}
          leading={<PinGlyph />}
        />
      )
    case 'textarea':
      return (
        <TextInput
          multiline
          placeholder={field.placeholder}
          placeholderTextColor={ONB.subtle}
          accessibilityLabel={field.label}
          value={(value as string) || ''}
          onChangeText={onChange}
          textAlignVertical="top"
          style={{
            height: 79.5,
            borderRadius: 4,
            borderWidth: 1,
            borderColor: ONB.border,
            paddingHorizontal: 16,
            paddingTop: 12,
            fontSize: 17,
            color: ONB.dark,
            ...({ outlineStyle: 'none' } as object),
          }}
        />
      )
    case 'select':
      return <SelectPill value={value as string | undefined} placeholder={field.placeholder} options={field.options || []} onChange={onChange} />
    case 'radio':
      return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 26, rowGap: 14 }}>
          {(field.options || []).map((o) => (
            <RadioRow key={o} label={o} selected={value === o} onPress={() => onChange(o)} />
          ))}
        </View>
      )
    case 'chips': {
      const arr = Array.isArray(value) ? (value as string[]) : []
      return (
        <ChipWrap>
          {(field.options || []).map((opt) => {
            const selected = arr.includes(opt)
            return <Chip key={opt} label={opt} selected={selected} onPress={() => onChange(selected ? arr.filter((v) => v !== opt) : [...arr, opt])} />
          })}
        </ChipWrap>
      )
    }
    default:
      return null
  }
}

const Divider = ({ marginTop }: { marginTop: number }) => <View style={{ height: 1, backgroundColor: ONB.border, marginTop }} />

/**
 * Figma: Onboarding/<Role>/Select your Interests (2).png — per-role details
 * form (progress 3 of 5). Student has the education-level tabs; the others
 * start with a divider under the subtitle. Header copy follows the frames
 * ("Tell us about yourself" for Student, "Select your Interests" otherwise).
 */
export default function RoleDetailsStep({
  role,
  values,
  setValues,
  onBack,
  onNext,
  total,
  current = 3,
}: {
  role: RoleId
  values: Record<string, unknown>
  setValues: (v: Record<string, unknown>) => void
  onBack?: () => void
  onNext: () => void
  total: number
  current?: number
}) {
  const config = ROLE_FORMS[role]
  const segKey = config.segmented?.id ?? 'eduLevel'
  const level = (values[segKey] as string) ?? config.segmented?.options[0]
  const update = (id: string, val: unknown) => setValues({ ...values, [id]: val })

  const renderField = (field: FormField) => (
    <Field key={field.id} label={field.label} style={{ flex: 1 }}>
      <FieldControl field={field} value={values[field.id]} onChange={(v) => update(field.id, v)} />
    </Field>
  )

  return (
    <OnbScreen
      title={role === 'student' ? 'Tell us about yourself' : 'Select your Interests'}
      onBack={onBack}
      onSkip={onNext}
      current={current}
      total={total}
      contentTop={23}
      cta={{ label: 'Continue', onPress: onNext }}
    >
      <Text style={{ fontSize: 19.3, lineHeight: 28, fontFamily: 'Graphik-Semibold', color: ONB.dark }}>{config.title}</Text>
      <Text style={{ fontSize: 12, lineHeight: 16, color: ONB.dark, marginTop: 5 }}>{config.subtitle}</Text>

      {config.segmented ? (
        <View style={{ marginTop: 9.5, flexDirection: 'row', gap: 17, borderBottomWidth: 1, borderBottomColor: ONB.border }}>
          {config.segmented.options.map((o) => {
            const active = o === level
            return (
              <Pressable key={o} onPress={() => setValues({ ...values, [segKey]: o })} accessibilityRole="tab" accessibilityState={{ selected: active }} style={{ paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: active ? '#2979ff' : 'transparent', marginBottom: -1 }}>
                <Text style={{ fontSize: 14, lineHeight: 24, fontFamily: 'Graphik-Medium', color: active ? '#2979ff' : ONB.subtle }}>{o}</Text>
              </Pressable>
            )
          })}
        </View>
      ) : (
        <Divider marginTop={24} />
      )}

      <View style={{ marginTop: config.segmented ? 23 : 21.5, gap: 20 }}>
        {config.fields.map((field, i) => {
          if ('row' in field) {
            return (
              <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
                {field.row.map(renderField)}
              </View>
            )
          }
          // The Freelancer frame separates the status/preferences block with a rule.
          const separated = field.type === 'radio'
          return (
            <View key={field.id} style={separated ? { paddingTop: 4 } : undefined}>
              {separated ? <View style={{ height: 1, backgroundColor: ONB.border, marginBottom: 20 }} /> : null}
              {renderField(field)}
            </View>
          )
        })}
      </View>
    </OnbScreen>
  )
}
