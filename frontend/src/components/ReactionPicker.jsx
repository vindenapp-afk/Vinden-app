import { useEffect, useRef, useState } from 'react'
import { Box, Flex, Text } from '@radix-ui/themes'
import { ThumbsUp } from 'lucide-react'
import { REACTIONS, reactionFor } from '../data/commentsData.js'

const HOLD_MS = 380

// Press-and-hold reaction button, matching the Figma "Before Reaction" →
// "Tap on reaction icon" → "Reaction → <emotion>" flow: a quick tap toggles
// the default Like reaction, a press-and-hold reveals the full emoji picker.
export default function ReactionPicker({ reaction, count, onChange, size = 16 }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const timerRef = useRef(null)
  const longPressRef = useRef(false)

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const handlePointerDown = (e) => {
    e.stopPropagation()
    longPressRef.current = false
    timerRef.current = setTimeout(() => {
      longPressRef.current = true
      setPickerOpen(true)
    }, HOLD_MS)
  }

  const handlePointerUp = (e) => {
    e.stopPropagation()
    clearTimer()
    if (!longPressRef.current && !pickerOpen) {
      onChange(reaction ? null : 'like')
    }
  }

  const handlePointerLeave = () => {
    clearTimer()
  }

  const selectReaction = (key, e) => {
    e.stopPropagation()
    onChange(key === reaction ? null : key)
    setPickerOpen(false)
  }

  // The press-and-hold gesture that reveals the full emoji picker has no
  // universal keyboard equivalent, so a keyboard/screen-reader user (routed
  // here via the global .tap-target Enter/Space handler, since this button
  // otherwise only listens for pointer events) gets the same fallback a
  // quick tap gives: toggle the default Like reaction.
  const handleClick = (e) => {
    e.stopPropagation()
    // Real pointer clicks are already fully handled by
    // handlePointerDown/handlePointerUp above (pointer events cover mouse
    // too) — without this guard a real click would toggle the reaction
    // twice. `detail === 0` is how the DOM marks a click that didn't come
    // from an actual pointer press, which is exactly the case here: the
    // global .tap-target handler calling `element.click()` in response to
    // a keyboard Enter/Space.
    if (e.detail !== 0) return
    if (longPressRef.current) return
    onChange(reaction ? null : 'like')
  }

  useEffect(() => {
    if (!pickerOpen) return undefined
    const handleKeydown = (e) => {
      if (e.key === 'Escape') setPickerOpen(false)
    }
    document.addEventListener('keydown', handleKeydown)
    return () => document.removeEventListener('keydown', handleKeydown)
  }, [pickerOpen])

  const active = reaction ? reactionFor(reaction) : null

  return (
    <Box style={{ position: 'relative' }}>
      {pickerOpen && (
        <>
          <Box
            onClick={(e) => {
              e.stopPropagation()
              setPickerOpen(false)
            }}
            style={{ position: 'fixed', inset: 0, zIndex: 69 }}
          />
          <Flex
            align="center"
            gap="1"
            className="reaction-picker-pop"
            style={{
              position: 'absolute',
              bottom: '130%',
              left: -8,
              background: 'var(--color-panel-solid)',
              borderRadius: 999,
              padding: '6px 8px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
              border: '1px solid var(--gray-5)',
              zIndex: 70,
              whiteSpace: 'nowrap',
            }}
          >
            {REACTIONS.map((r) => (
              <Box
                key={r.key}
                className="tap-target"
                onClick={(e) => selectReaction(r.key, e)}
                title={r.label}
                style={{ fontSize: 22, lineHeight: 1, padding: 3, transform: reaction === r.key ? 'scale(1.15)' : 'none' }}
              >
                {r.emoji}
              </Box>
            ))}
          </Flex>
        </>
      )}

      <Flex
        align="center"
        gap="1"
        className="tap-target action-hit"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        aria-label={active ? `Reaction: ${active.label} — activate to change` : 'Like'}
        style={{ userSelect: 'none' }}
      >
        {active ? (
          <Text style={{ fontSize: size + 2, lineHeight: 1 }}>{active.emoji}</Text>
        ) : (
          <ThumbsUp size={size} color="var(--gray-10)" />
        )}
        <Text size="2" color={active ? undefined : 'gray'} weight={active ? 'medium' : 'regular'}>
          {count}
        </Text>
      </Flex>
    </Box>
  )
}
