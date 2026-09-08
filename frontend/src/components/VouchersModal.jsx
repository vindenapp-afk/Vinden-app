import { useState } from 'react'
import { Flex, Text, Box, Badge } from '@radix-ui/themes'
import BottomSheet from './BottomSheet.jsx'
import { getVouchersForSkill } from '../data/workData.js'

const VISIBLE_CAP = 3

// "Profile / Vouchers modal" from Figma's Analytics & Profile (AI Layer) —
// tapping a peer-verified skill on the Reputation view opens this list of
// who vouched for it.
export default function VouchersModal({ open, onClose, skill }) {
  const [expanded, setExpanded] = useState(false)
  if (!skill) return null

  const vouchers = getVouchersForSkill(skill.skill, skill.vouchedBy, skill.seniorCount)
  const visible = expanded ? vouchers : vouchers.slice(0, VISIBLE_CAP)
  const remaining = vouchers.length - visible.length

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setExpanded(false)
        onClose()
      }}
    >
      <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 4 }}>
        {skill.skill}
      </Text>
      <Text size="2" color="gray" style={{ display: 'block', marginBottom: 16 }}>
        Vouched by {skill.vouchedBy} peers{skill.seniorCount > 0 ? ` · ${skill.seniorCount} senior` : ''}
      </Text>

      <Flex direction="column" gap="3">
        {visible.map((v) => (
          <Flex key={v.id} align="start" gap="3">
            <Flex
              align="center"
              justify="center"
              style={{ width: 36, height: 36, borderRadius: '50%', background: v.avatarColor, flexShrink: 0 }}
            >
              <Text size="2" weight="bold" style={{ color: 'white' }}>
                {v.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
              </Text>
            </Flex>
            <Box>
              <Flex align="center" gap="2">
                <Text size="2" weight="bold">{v.name}</Text>
                {v.senior && (
                  <Badge color="amber" variant="soft" radius="full">
                    Senior
                  </Badge>
                )}
              </Flex>
              {v.note && (
                <Text size="2" color="gray">
                  &ldquo;{v.note}&rdquo;
                </Text>
              )}
            </Box>
          </Flex>
        ))}

        {remaining > 0 && (
          <Text size="2" color="accent" className="tap-target" onClick={() => setExpanded(true)}>
            {remaining} more
          </Text>
        )}
      </Flex>
    </BottomSheet>
  )
}
