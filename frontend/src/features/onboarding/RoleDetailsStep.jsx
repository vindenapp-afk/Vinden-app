import { Flex, Text, Button, TextField, TextArea, Select, RadioGroup } from '@radix-ui/themes'
import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { MapPin } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'
import Chip from '../../components/Chip.jsx'
import { ROLE_FORMS } from '../../data/roleForms.js'

function FieldControl({ field, value, onChange }) {
  switch (field.type) {
    case 'text':
      return <TextField.Root size="3" placeholder={field.placeholder} aria-label={field.label} value={value || ''} onChange={(e) => onChange(e.target.value)} />
    case 'search':
      return (
        <TextField.Root size="3" placeholder={field.placeholder} aria-label={field.label} value={value || ''} onChange={(e) => onChange(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      )
    case 'location':
      return (
        <TextField.Root size="3" placeholder={field.placeholder} aria-label={field.label} value={value || ''} onChange={(e) => onChange(e.target.value)}>
          <TextField.Slot>
            <MapPin size={15} />
          </TextField.Slot>
        </TextField.Root>
      )
    case 'textarea':
      return <TextArea size="3" placeholder={field.placeholder} aria-label={field.label} value={value || ''} onChange={(e) => onChange(e.target.value)} />
    case 'select':
      return (
        <Select.Root size="3" value={value || undefined} onValueChange={onChange}>
          <Select.Trigger aria-label={field.label || field.placeholder} placeholder={field.placeholder} style={{ width: '100%' }} />
          <Select.Content>
            {field.options.map((opt) => (
              <Select.Item key={opt} value={opt}>{opt}</Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
      )
    case 'radio':
      return (
        <RadioGroup.Root value={value || ''} onValueChange={onChange}>
          <Flex direction="column" gap="2">
            {field.options.map((opt) => (
              <Text as="label" key={opt} size="2">
                <Flex gap="2" align="center">
                  <RadioGroup.Item value={opt} /> {opt}
                </Flex>
              </Text>
            ))}
          </Flex>
        </RadioGroup.Root>
      )
    case 'chips':
      return (
        <Flex gap="2" wrap="wrap">
          {field.options.map((opt) => {
            const selected = Array.isArray(value) && value.includes(opt)
            return (
              <Chip
                key={opt}
                label={opt}
                selected={selected}
                onClick={() => {
                  const arr = Array.isArray(value) ? value : []
                  onChange(selected ? arr.filter((v) => v !== opt) : [...arr, opt])
                }}
              />
            )
          })}
        </Flex>
      )
    default:
      return null
  }
}

export default function RoleDetailsStep({ role, values, setValues, onBack, onNext, total, current }) {
  const config = ROLE_FORMS[role]
  // The segmented control fills whichever schema field `config.segmented.id` names.
  const segKey = config.segmented?.id ?? 'eduLevel'
  const level = values[segKey] ?? config.segmented?.options[0]
  const setLevel = (v) => setValues({ ...values, [segKey]: v })

  const update = (id, val) => setValues({ ...values, [id]: val })

  return (
    <PhoneShell>
      <ScreenHeader title="" onBack={onBack} onSkip={onNext} />
      <StepProgress total={total} current={current} />
      <Flex direction="column" gap="1" px="5" mb="4">
        <Text size="5" weight="bold">{config.title}</Text>
        <Text size="2" color="gray">{config.subtitle}</Text>
      </Flex>

      <Flex direction="column" gap="4" px="5" flexGrow="1" className="no-scrollbar" style={{ overflowY: 'auto' }}>
        {config.segmented && (
          <Flex style={{ background: 'var(--gray-3)', borderRadius: 'var(--radius-3)', padding: 3 }}>
            {config.segmented.options.map((opt) => (
              <Flex
                key={opt}
                flexGrow="1"
                align="center"
                justify="center"
                py="1"
                className="tap-target"
                onClick={() => setLevel(opt)}
                style={{
                  borderRadius: 'var(--radius-2)',
                  background: level === opt ? 'var(--color-surface)' : 'transparent',
                  boxShadow: level === opt ? 'var(--shadow-2)' : 'none',
                }}
              >
                <Text size="1" weight="medium">{opt}</Text>
              </Flex>
            ))}
          </Flex>
        )}

        {config.fields.map((field, i) => {
          if (field.row) {
            return (
              <Flex gap="3" key={i}>
                {field.row.map((f) => (
                  <Flex direction="column" gap="1" flexGrow="1" key={f.id} style={{ minWidth: 0 }}>
                    <Text size="2" weight="medium">{f.label}</Text>
                    <FieldControl field={f} value={values[f.id]} onChange={(v) => update(f.id, v)} />
                  </Flex>
                ))}
              </Flex>
            )
          }
          return (
            <Flex direction="column" gap="1" key={field.id}>
              <Text size="2" weight="medium">{field.label}</Text>
              <FieldControl field={field} value={values[field.id]} onChange={(v) => update(field.id, v)} />
            </Flex>
          )
        })}
      </Flex>

      <Flex px="5" pb="5" pt="4">
        <Button size="3" style={{ width: '100%' }} onClick={onNext}>
          Continue
        </Button>
      </Flex>
    </PhoneShell>
  )
}
