import { Image, View } from 'nitro-ui-renderer'
import { tithiIllumination } from '../lib/lunar'
import { MOON_FULL, MOON_SHADES } from './moonImages'
import { DARK, LIGHT } from './theme'

/**
 * A dark disc, a lit semicircle and the projected ellipse of the terminator, in theme colours only:
 * the lit side is the theme's lightest ink, the night side its darkest. Compressing a circle
 * horizontally adds light for a gibbous moon and covers light for a crescent. `sphere` draws
 * the real moon instead: a photo-lit disc and that tithi's shadow mask on top. No child is clipped.
 */
export function MoonGlyph({ tithi, size, dark, sphere = false }: {
  tithi: number
  size: number
  dark: boolean
  sphere?: boolean
}) {
  if (sphere) {
    return (
      <View layout={{ width: size, height: size }}>
        <Image image={MOON_FULL} resizeMode="contain" layout={{ position: 'absolute', left: 0, top: 0, width: size, height: size }} />
        <Image image={MOON_SHADES[((tithi % 30) + 30) % 30]!} resizeMode="contain" layout={{ position: 'absolute', left: 0, top: 0, width: size, height: size }} />
      </View>
    )
  }
  const t = dark ? DARK : LIGHT
  const light = dark ? t.foreground : t.card
  const shadow = dark ? t.selected : t.foreground
  const diameter = size - 2
  const radius = diameter / 2
  const waxing = tithi < 15
  const fraction = tithiIllumination(tithi)
  const fill = fraction > 0.5 ? light : shadow
  return (
    <View
      layout={{ width: size, height: size, borderWidth: 1 }}
      style={{ background: shadow, cornerRadius: size / 2, borderColor: dark ? t.border : t.foreground }}
    >
      <View
        layout={{ width: radius, height: diameter, alignSelf: waxing ? 'flex-end' : 'flex-start' }}
        style={{
          background: fraction === 0 ? shadow : light,
          cornerRadius: radius,
          maskedCorners: waxing ? ['topRight', 'bottomRight'] : ['topLeft', 'bottomLeft'],
        }}
      />
      <View
        layout={{ width: diameter, height: diameter, marginTop: -diameter }}
        style={{ cornerRadius: radius, scaleX: Math.abs(2 * fraction - 1), background: fill }}
      />
    </View>
  )
}
