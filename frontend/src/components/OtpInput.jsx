import { Flex } from '@radix-ui/themes'
import { useRef } from 'react'

export default function OtpInput({ length = 6, value, onChange, error }) {
  const refs = useRef([])

  const digits = value.split('').concat(Array(length).fill('')).slice(0, length)

  const setDigit = (idx, char) => {
    const next = digits.slice()
    next[idx] = char
    onChange(next.join(''))
  }

  const handleChange = (idx, e) => {
    const raw = e.target.value.replace(/[^0-9]/g, '')
    if (!raw) {
      setDigit(idx, '')
      return
    }
    const char = raw[raw.length - 1]
    setDigit(idx, char)
    if (idx < length - 1) refs.current[idx + 1]?.focus()
  }

  const handleKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      refs.current[idx - 1]?.focus()
    }
  }

  return (
    <Flex gap="2" justify="between">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={d}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          inputMode="numeric"
          maxLength={1}
          style={{
            width: 44,
            height: 52,
            textAlign: 'center',
            fontSize: 20,
            fontWeight: 600,
            borderRadius: 'var(--radius-3)',
            border: `1px solid ${error ? 'var(--red-8)' : 'var(--gray-6)'}`,
            outline: 'none',
            background: 'var(--color-surface)',
            color: 'var(--gray-12)',
          }}
        />
      ))}
    </Flex>
  )
}
