import { Image, View } from 'react-native'

// role-icons.png is a 1024x1536 (2 cols x 2 rows, 512x768 per cell) sprite
// downloaded from the Figma "Tell us about yourself" frame: each cell has an
// illustrated icon with a text label baked in below it. RoleSelectStep
// renders its own label via <Text>, so this crops out just the icon glyph
// (roughly the top ~55% of each cell) rather than showing the whole cell.
//
// TODO: the crop rect below is a visual estimate (no image-cropping tool was
// available in the environment that built this), not a Figma-verified pixel
// rect — nudge CROP if the icon looks off-center or clipped on a real device.
const SPRITE_W = 1024
const SPRITE_H = 1536
const CELL_W = SPRITE_W / 2
const CELL_H = SPRITE_H / 2
const CROP = { x: 90, y: 70, w: 330, h: 330 } // within a cell, icon-only region

const CELL_ORIGIN: Record<0 | 1 | 2 | 3, { x: number; y: number }> = {
  0: { x: 0, y: 0 },
  1: { x: CELL_W, y: 0 },
  2: { x: 0, y: CELL_H },
  3: { x: CELL_W, y: CELL_H },
}

export function RoleIcon({ icon, size = 32 }: { icon: 0 | 1 | 2 | 3; size?: number }) {
  const scale = size / CROP.w
  const cell = CELL_ORIGIN[icon]
  const left = -(cell.x + CROP.x) * scale
  const top = -(cell.y + CROP.y) * scale

  return (
    <View style={{ width: size, height: size, borderRadius: 999, overflow: 'hidden', backgroundColor: '#fefefe' }}>
      <Image
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        source={require('../../assets/onboarding/role-icons.png')}
        style={{ position: 'absolute', left, top, width: SPRITE_W * scale, height: SPRITE_H * scale }}
        resizeMode="cover"
      />
    </View>
  )
}
