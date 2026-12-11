import { useEffect, useState } from 'react'
import { Flex, Text, Box, Button, TextArea } from '@radix-ui/themes'
import { CheckIcon } from '@radix-ui/react-icons'
import BottomSheet from './BottomSheet.jsx'

const NOTE_MAX = 140

// The Vouch Flow (AI Layer) from Figma: pick the skill(s) this work
// demonstrates, add an optional note, then Default -> Submitting -> Success.
export default function VouchSheet({ open, onClose, post, onSubmit }) {
  const [step, setStep] = useState('form') // form | submitting | success
  const [skills, setSkills] = useState([])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setStep('form')
      setSkills([])
      setNote('')
      setError('')
    }
  }, [open])

  if (!post) return null
  const skillOptions = post.tags?.slice(0, 3) || []

  const toggleSkill = (skill) => {
    setSkills((prev) => (prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]))
  }

  // Success is shown only after the server accepted every vouch; on failure
  // the form comes back with the error so the user can try again.
  const handleSubmit = async () => {
    setStep('submitting')
    setError('')
    try {
      await onSubmit?.({ skills, note: note.trim() })
      setStep('success')
    } catch (err) {
      setError(err?.message || 'Could not save your vouch. Please try again.')
      setStep('form')
    }
  }

  return (
    <BottomSheet open={open} onClose={() => step !== 'submitting' && onClose()}>
      {step !== 'success' ? (
        <>
          <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 4 }}>
            What are you vouching for?
          </Text>
          <Text size="2" color="gray" style={{ display: 'block', marginBottom: 16 }}>
            Pick the skill(s) this work demonstrates.
          </Text>

          <Flex gap="2" wrap="wrap" mb="3">
            {skillOptions.map((skill) => {
              const selected = skills.includes(skill)
              return (
                <button
                  type="button"
                  key={skill}
                  className="tap-target"
                  aria-pressed={selected}
                  disabled={step !== 'form'}
                  onClick={() => toggleSkill(skill)}
                  style={{
                    font: 'inherit',
                    cursor: 'pointer',
                    padding: '8px 14px',
                    borderRadius: 999,
                    border: selected ? '1px solid var(--accent-9)' : '1px solid var(--gray-6)',
                    color: selected ? 'var(--accent-11)' : 'var(--gray-11)',
                    background: selected ? 'var(--accent-3)' : 'transparent',
                    fontSize: 14,
                    fontWeight: 500,
                  }}
                >
                  {skill}
                </button>
              )
            })}
          </Flex>

          <Box mb="1">
            <TextArea
              placeholder="Optional — say why this vouch matters (140 chars)"
              value={note}
              disabled={step === 'submitting'}
              onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
              rows={3}
            />
          </Box>
          <Text size="1" color="gray" style={{ display: 'block', textAlign: 'right', marginBottom: 16 }}>
            {NOTE_MAX - note.length} left
          </Text>

          {error && (
            <Text size="2" color="red" role="alert" style={{ display: 'block', marginBottom: 12 }}>
              {error}
            </Text>
          )}
          <Flex gap="3">
            <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} disabled={step === 'submitting'} onClick={onClose}>
              Cancel
            </Button>
            <Button size="3" style={{ flex: 1 }} disabled={skills.length === 0 || step === 'submitting'} onClick={handleSubmit}>
              {step === 'submitting' ? 'Submitting…' : 'Submit vouch'}
            </Button>
          </Flex>
        </>
      ) : (
        <Flex direction="column" align="center" gap="3" py="4">
          <Flex
            align="center"
            justify="center"
            style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--jade-3)' }}
          >
            <CheckIcon width="28" height="28" style={{ color: 'var(--jade-9)' }} />
          </Flex>
          <Text size="4" weight="bold" align="center">
            Thanks — your vouch helps recruiters find real talent.
          </Text>
          <Text size="2" color="gray" align="center">
            This helps Vinden surface {post.author?.name || 'their'}&apos;s work to the right people.
          </Text>
          <Button size="3" style={{ width: '100%', marginTop: 8 }} onClick={onClose}>
            Done
          </Button>
        </Flex>
      )}
    </BottomSheet>
  )
}
