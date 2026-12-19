import { useEffect, useMemo, useState } from 'react'
import { Image, View } from 'nitro-ui-renderer'
import { AppIcons } from 'app-appicons'
import charcoal from '../assets/wallpapers/charcoal.png'
import paper from '../assets/wallpapers/paper.png'
import midnight from '../assets/wallpapers/midnight.png'
import orbit from '../assets/wallpapers/orbit.png'
import bloom from '../assets/wallpapers/bloom.png'
import tide from '../assets/wallpapers/tide.png'
import moon from '../assets/wallpapers/moon.png'
import { tr, type Lang } from '../lib/i18n'
import { Button, Section } from './components'
import { isIOS } from './feedback'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme } from './theme'
import { showToast } from './toast'

const designs = Object.entries({ charcoal, paper, midnight, orbit, bloom, tide, moon })

export function WallpaperPicker({ lang }: { lang: Lang }) {
  const theme = useTheme()
  const native = useMemo(() => new AppIcons(), [])
  const [style, setStyle] = useState<string>()
  const [busy, setBusy] = useState(false)
  const ios = isIOS()
  // Moon is a live wallpaper, so it exists only on Android.
  const shown = ios ? designs.filter(([name]) => name !== 'moon') : designs
  useEffect(() => {
    void native.wallpaperStyle().then(name => setStyle(current => current ?? name)).catch(() => {})
  }, [native])

  async function open(runShortcut = false) {
    if (busy) return
    setBusy(true)
    try {
      if (!await native.openWallpaper(style ?? 'charcoal', runShortcut)) showToast(tr('wallpaperFailed', lang))
    } catch {
      showToast(tr('wallpaperFailed', lang))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title={tr('yearWallpaper', lang)}>
      <View layout={{ paddingVertical: 16, paddingHorizontal: 8, gap: 16 }}>
        {Array.from({ length: Math.ceil(shown.length / 3) }, (_, row) => row * 3).map(start => (
          <View key={start} layout={{ flexDirection: 'row' }}>
            {shown.slice(start, start + 3).map(([name, image]) => {
              const active = (style ?? 'charcoal') === name
              return (
                <Pressable key={name} haptic="selection" onPress={() => setStyle(name)}
                  layout={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  {/* Concentric corners: outer ring radius = inner radius (14) + padding (3) + border (2). */}
                  <View layout={{ padding: 3, borderWidth: 2 }} style={{ cornerRadius: 19,
                    borderColor: active ? theme.primary : '#00000000' }}>
                    {/* The image itself does not clip on Android, so a clipping frame rounds it. */}
                    <View layout={{ width: 80, height: 168, overflow: 'hidden', borderWidth: 1 }}
                      style={{ cornerRadius: 14, borderColor: theme.separator }}>
                      <Image image={image} resizeMode="cover" layout={{ width: '100%', height: '100%' }} />
                    </View>
                  </View>
                  <T size="footnote" weight={active ? 'semibold' : 'medium'} color={active ? theme.foreground : theme.secondary}>
                    {name.charAt(0).toUpperCase() + name.slice(1)}
                  </T>
                </Pressable>
              )
            })}
            {/* Fillers keep a short last row on the same three-column grid. */}
            {Array.from({ length: 3 - shown.slice(start, start + 3).length }, (_, i) => (
              <View key={`filler${i}`} layout={{ flex: 1 }} />
            ))}
          </View>
        ))}
        <View layout={{ paddingHorizontal: 8, gap: 10 }}>
          <Button label={tr(ios ? 'shareWallpaper' : 'setWallpaper', lang)} onPress={() => void open()} />
          <T size="sm" color={theme.secondary}>{tr(ios ? 'yearShortcut' : 'yearLive', lang)}</T>
          {ios && <Button tone="secondary" label={tr('runWallpaper', lang)} onPress={() => void open(true)} />}
        </View>
      </View>
    </Section>
  )
}
