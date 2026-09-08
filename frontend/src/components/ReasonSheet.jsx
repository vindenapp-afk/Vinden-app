import { useState } from 'react'
import { Flex, Text, Box, Button, TextArea } from '@radix-ui/themes'
import { CheckIcon, ChevronDownIcon } from '@radix-ui/react-icons'
import BottomSheet from './BottomSheet.jsx'

// Shared "Select a reason" bottom sheet used by both Leave Community and
// Report an Issue in Figma: a dropdown-style reason list where picking
// "Other" reveals a freeform textarea, then a colored submit button.
export default function ReasonSheet({ open, onClose, title, placeholder, reasons, submitLabel, color = 'red', onSubmit }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [customReason, setCustomReason] = useState('')

  const canSubmit = reason && (reason !== 'Other' || customReason.trim().length > 0)

  const reset = () => {
    setPickerOpen(false)
    setReason('')
    setCustomReason('')
  }

  const handleClose = () => {
    reset()
    onClose()
  }

  const handleSubmit = () => {
    if (!canSubmit) return
    onSubmit?.(reason === 'Other' ? customReason.trim() : reason)
    reset()
  }

  return (
    <BottomSheet open={open} onClose={handleClose}>
      <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 16 }}>{title}</Text>

      <Box style={{ position: 'relative' }}>
        <Flex
          align="center"
          justify="between"
          className="tap-target"
          onClick={() => setPickerOpen((o) => !o)}
          style={{ border: '1px solid var(--gray-6)', borderRadius: 'var(--radius-3)', padding: '10px 14px' }}
        >
          <Text size="2" color={reason ? undefined : 'gray'}>{reason || placeholder}</Text>
          <ChevronDownIcon style={{ transform: pickerOpen ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
        </Flex>

        {pickerOpen && (
          <Box
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              marginTop: 4,
              background: 'var(--color-panel-solid)',
              border: '1px solid var(--gray-5)',
              borderRadius: 'var(--radius-3)',
              boxShadow: 'var(--shadow-4)',
              zIndex: 1,
              overflow: 'hidden',
            }}
          >
            {reasons.map((r) => (
              <Flex
                key={r}
                align="center"
                justify="between"
                className="tap-target"
                onClick={() => {
                  setReason(r)
                  setPickerOpen(false)
                }}
                px="3"
                py="2"
              >
                <Text size="2">{r}</Text>
                {reason === r && <CheckIcon style={{ color: 'var(--accent-9)' }} />}
              </Flex>
            ))}
          </Box>
        )}
      </Box>

      {reason === 'Other' && (
        <TextArea
          mt="3"
          variant="soft"
          placeholder={`Write your ${title.toLowerCase().includes('report') ? 'issue' : 'reason'}`}
          value={customReason}
          onChange={(e) => setCustomReason(e.target.value)}
          style={{ minHeight: 80 }}
        />
      )}

      <Flex gap="3" mt="5">
        <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} onClick={handleClose}>
          Cancel
        </Button>
        <Button size="3" color={color} style={{ flex: 1 }} disabled={!canSubmit} onClick={handleSubmit}>
          {submitLabel}
        </Button>
      </Flex>
    </BottomSheet>
  )
}
