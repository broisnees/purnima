import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  GestureRecognizerState, Keyboard, PanGestureRecognizer, TapGestureRecognizer, View, useRootContext, useSafeAreaInsets, type ViewRef,
} from 'nitro-ui-renderer'
import { Icon, type IconName } from './Icon'
import type { HapticKind } from 'app-haptics'
import { haptic as feel } from './feedback'
import { SPRING } from './motion'
import { Pressable } from './Pressable'
import { T } from './T'
import { RADIUS, ROW, useTheme } from './theme'
import { InTabs, RAIL, useWindow } from './window'

/**
 * T3 mobile page: a header on the chrome color, then the content on a sheet with rounded top
 * corners. One rounded clip per page, never per row.
 */
export function Page({ header, children }: { header: ReactNode; children: ReactNode }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const inTabs = useContext(InTabs)
  return (
    // Turned sideways, the notch and Android's button bar are at the sides.
    <View layout={{ flex: 1, paddingLeft: inTabs ? 0 : insets.left, paddingRight: insets.right }} style={{ background: t.chrome }}>
      <View layout={{ paddingTop: insets.top }}>{header}</View>
      <View
        layout={{ flex: 1, overflow: 'hidden' }}
        style={{ background: t.screen, cornerRadius: RADIUS.group, maskedCorners: ['topLeft', 'topRight'] }}
      >
        {children}
      </View>
    </View>
  )
}

/**
 * A sideways page: one thing whole on the left, as tall as the screen, and the header over what goes with it on
 * the right.
 */
export function SplitPage({ left, leftWidth, header, children }: { left: ReactNode; leftWidth: number; header: ReactNode; children: ReactNode }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View layout={{ flex: 1, flexDirection: 'row', paddingTop: insets.top, paddingRight: insets.right }} style={{ background: t.screen }}>
      <View layout={{ width: leftWidth, overflow: 'hidden' }}>{left}</View>
      <View layout={{ width: 1 }} style={{ background: t.separator }} />
      <View layout={{ flex: 1, overflow: 'hidden' }}>
        {header}
        <View layout={{ flex: 1 }}>{children}</View>
      </View>
    </View>
  )
}

/** The left column of a list page turned sideways: its header and tools, with the list beside it. */
export function useToolsWidth(): number {
  const { w } = useWindow()
  return Math.round(Math.min(380, (w - RAIL) * 0.38))
}

export function Header({
  title, subtitle, subtitleAccessory, leading, actions, onTitlePress, titleGestures,
}: {
  title: string
  subtitle?: string
  /** A small tappable item that trails the subtitle on its line (the weather). */
  subtitleAccessory?: ReactNode
  leading?: ReactNode
  actions?: ReactNode
  onTitlePress?: () => void
  /** Recognizers on the whole title column, e.g. a sideways swipe that turns the month. */
  titleGestures?: PanGestureRecognizer[]
}) {
  const t = useTheme()
  // A tappable title (the month picker) never shrinks, so its year is never cut; the chevron says it opens.
  const titleBlock = (
    <View layout={{ flexShrink: onTitlePress ? 0 : 1 }}>
      {onTitlePress ? (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T size="title" weight="bold" color={t.foreground} numberOfLines={1}>{title}</T>
          <Icon name="chevron-down" size={22} color={t.iconMuted} />
        </View>
      ) : (
        <T size="title" weight="bold" color={t.foreground} numberOfLines={1}>{title}</T>
      )}
      {subtitle !== undefined && subtitleAccessory === undefined && <T size="footnote" weight="medium" color={t.secondary} numberOfLines={1}>{subtitle}</T>}
    </View>
  )
  const subtitleRow = subtitle !== undefined && subtitleAccessory !== undefined && (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <T size="footnote" weight="medium" color={t.secondary} numberOfLines={1} layout={{ flexShrink: 1 }}>{subtitle}</T>
      {subtitleAccessory}
    </View>
  )
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingLeft: leading ? 4 : 20, paddingRight: 8, paddingVertical: 6 }}>
      {leading}
      <View gestureRecognizers={titleGestures} layout={{ flex: 1, marginLeft: leading ? 4 : 0, alignSelf: 'stretch', justifyContent: 'center' }}>
        {onTitlePress ? <Pressable onPress={onTitlePress} layout={{ alignSelf: 'flex-start', paddingTop: 4, paddingBottom: subtitleRow ? 0 : 4 }}>{titleBlock}</Pressable> : titleBlock}
        {subtitleRow}
      </View>
      <View layout={{ flexDirection: 'row', alignItems: 'center' }}>{actions}</View>
    </View>
  )
}

export function IconButton({
  icon, onPress, onLongPress, color, size = 48, iconSize = 26, background, haptic, keepKeyboard,
}: {
  icon: IconName
  onPress: () => void
  onLongPress?: () => void
  haptic?: HapticKind | false
  keepKeyboard?: boolean
  color?: string
  size?: number
  iconSize?: number
  background?: string
}) {
  const t = useTheme()
  // Hit area at least 48 × 48 (Android's minimum touch target) even when the visible circle is
  // smaller; the negative margin keeps the layout footprint at `size`, so nothing moves.
  const hit = Math.max(48, size)
  const out = (hit - size) / 2
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      haptic={haptic ?? 'light'}
      keepKeyboard={keepKeyboard}
      pressScale={0.86}
      layout={{ width: hit, height: hit, margin: -out, alignItems: 'center', justifyContent: 'center' }}
    >
      <View layout={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} style={{ background, cornerRadius: size / 2 }}>
        <Icon name={icon} size={iconSize} color={color ?? t.icon} />
      </View>
    </Pressable>
  )
}

/** Grouped section: muted title, one rounded card, optional footer. */
export function Section({ title, footer, children, trailing }: { title?: string; footer?: string; children: ReactNode; trailing?: ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ gap: 8 }}>
      {title !== undefined && (
        <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
          <T size="footnote" weight="medium" color={t.secondary} layout={{ flex: 1 }} numberOfLines={1}>{title}</T>
          {trailing}
        </View>
      )}
      <View style={{ background: t.groupedCard, cornerRadius: RADIUS.card }} layout={{ overflow: 'hidden' }}>{children}</View>
      {footer !== undefined && <T size="footnote" color={t.secondary} layout={{ paddingHorizontal: 16 }}>{footer}</T>}
    </View>
  )
}

export function Separator({ inset = 16 }: { inset?: number }) {
  const t = useTheme()
  return <View layout={{ height: 1, marginLeft: inset, marginRight: 16 }} style={{ background: t.separator }} />
}

export function RowIcon({ icon, color, background }: { icon: IconName; color: string; background: string }) {
  return (
    <View layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} style={{ background, cornerRadius: 14 }}>
      <Icon name={icon} size={24} color={color} />
    </View>
  )
}

export function Row({
  label, description, icon, iconColor, iconBackground, trailing, onPress, labelColor, chevron,
}: {
  label: string
  description?: string
  icon?: IconName
  iconColor?: string
  iconBackground?: string
  trailing?: ReactNode
  onPress?: () => void
  labelColor?: string
  chevron?: boolean
}) {
  const t = useTheme()
  const body = (
    <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: ROW, paddingHorizontal: 16, paddingVertical: 10, gap: 14 }}>
      {icon !== undefined && <RowIcon icon={icon} color={iconColor ?? t.foreground} background={iconBackground ?? t.selected} />}
      <View layout={{ flex: 1 }}>
        <T weight="medium" color={labelColor ?? t.foreground}>{label}</T>
        {description !== undefined && <T size="sm" color={t.secondary}>{description}</T>}
      </View>
      {trailing}
      {chevron === true && <Icon name="chevron-right" size={22} color={t.iconMuted} />}
    </View>
  )
  return onPress ? <Pressable onPress={onPress} pressScale={0.985}>{body}</Pressable> : body
}

/** A setting that is on or off. The whole row flips it, so a tap beside the small switch still counts. */
export function SwitchRow({ value, onChange, ...row }: { label: string; description?: string; icon?: IconName; value: boolean; onChange: (v: boolean) => void }) {
  // The switch answers the finger at once. The setting follows when it has moved, since some redraw every screen;
  // a quick second tap only turns the switch back.
  const [shown, setShown] = useState(value)
  const live = useRef({ value, onChange })
  const wait = useRef<{ id: ReturnType<typeof setTimeout>; to: boolean } | null>(null)
  useLayoutEffect(() => {
    live.current = { value, onChange }
    if (wait.current === null) setShown(value)
  })
  const commit = useRef(() => {
    const to = wait.current?.to
    wait.current = null
    if (to !== undefined && to !== live.current.value) live.current.onChange(to)
  })
  useEffect(() => {
    const { current } = commit
    // Leaving the page right after a tap still keeps the choice.
    return () => {
      if (wait.current !== null) clearTimeout(wait.current.id)
      current()
    }
  }, [])
  const flip = () => {
    feel('selection')
    const to = !shown
    setShown(to)
    if (wait.current !== null) clearTimeout(wait.current.id)
    wait.current = { to, id: setTimeout(() => commit.current(), 200) }
  }
  return <Row {...row} trailing={<Toggle value={shown} />} onPress={flip} />
}

/** Equal-width options on a pill track; the selected one sits on a raised thumb. */
export function Segmented<V extends string | number>({
  options, value, onChange,
}: {
  options: readonly { value: V; label: string }[]
  value: V
  onChange: (v: V) => void
}) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', padding: 4, minHeight: 52 }} style={{ background: t.groupedCard, cornerRadius: 26 }}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            haptic="selection"
            layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 6 }}
            style={{ background: on ? (t.dark ? '#55565a' : '#ffffff') : undefined, cornerRadius: 22 }}
          >
            <T size="sm" weight={on ? 'bold' : 'medium'} color={on ? t.foreground : t.secondary} numberOfLines={1}>{o.label}</T>
          </Pressable>
        )
      })}
    </View>
  )
}

/**
 * An on/off switch drawn in the app's tokens: a pill track with a knob. It only shows the state; the
 * row around it takes the tap. With its own tap target inside the row's, one tap on the switch fired
 * both, and the second one flipped the setting straight back.
 */
export function Toggle({ value }: { value: boolean }) {
  const t = useTheme()
  const knob = useRef<ViewRef>(null)
  const lit = useRef<ViewRef>(null)
  const was = useRef<boolean | null>(null)
  useLayoutEffect(() => {
    const k = knob.current
    const l = lit.current
    if (k === null || l === null || was.current === value) return
    const to = () => { k.setTranslation(value ? 24 : 0, 0, 0); l.opacity = value ? 1 : 0 }
    if (was.current === null) to()
    else k.animateSpring(SPRING.snappy[0], SPRING.snappy[1], to).startAnimation()
    was.current = value
  }, [value])
  return (
    <View isUserInteractionEnabled={false} layout={{ width: 58, height: 34 }} style={{ background: t.toggleOff, cornerRadius: 17 }}>
      <View ref={lit} layout={{ position: 'absolute', top: 0, left: 0, width: 58, height: 34 }} style={{ background: t.primary, cornerRadius: 17 }} />
      <View ref={knob} layout={{ position: 'absolute', top: 3, left: 3, width: 28, height: 28 }} style={{ background: '#ffffff', cornerRadius: 14 }} />
    </View>
  )
}

export function Chip({ label, onPress, active, icon, surface, compact }: { label: string; onPress: () => void; active?: boolean; icon?: IconName; surface?: string; compact?: boolean }) {
  const t = useTheme()
  return (
    <Pressable
      onPress={onPress}
      haptic="light"
      pressScale={0.93}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: compact ? 40 : 46, paddingHorizontal: compact ? 14 : 16, flexShrink: 0 }}
      style={{ background: active ? t.foreground : surface ?? t.groupedCard, cornerRadius: compact ? 20 : 23 }}
    >
      {icon !== undefined && <Icon name={icon} size={20} color={active ? t.screen : t.secondary} />}
      <T size="sm" weight="medium" color={active ? t.screen : t.foreground} numberOfLines={1}>{label}</T>
    </Pressable>
  )
}

export function Empty({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  const t = useTheme()
  const { wide } = useWindow()
  return (
    <View layout={{ alignItems: 'center', paddingHorizontal: 32, paddingVertical: wide ? 28 : 48, gap: 10 }}>
      <View layout={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.groupedCard, cornerRadius: 38 }}>
        <Icon name={icon} size={38} color={t.iconMuted} />
      </View>
      <T size="headline" weight="semibold" color={t.foreground} textAlign="center">{title}</T>
      <T color={t.secondary} textAlign="center">{body}</T>
    </View>
  )
}

/** A full-width primary button. */
export function Button({ label, onPress, tone = 'primary', icon }: { label: string; onPress: () => void; tone?: 'primary' | 'secondary' | 'danger'; icon?: IconName }) {
  const t = useTheme()
  const bg = tone === 'primary' ? t.primary : tone === 'danger' ? t.dangerSoft : t.groupedCard
  const fg = tone === 'primary' ? t.onPrimary : tone === 'danger' ? t.danger : t.foreground
  return (
    <Pressable
      onPress={onPress}
      haptic="light"
      pressScale={0.97}
      layout={{ flexDirection: 'row', minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 }}
      style={{ background: bg, cornerRadius: 28 }}
    >
      {icon !== undefined && <Icon name={icon} size={24} color={fg} />}
      <T weight="semibold" color={fg}>{label}</T>
    </Pressable>
  )
}

/** Height of the Home tab bar above the bottom safe area; screens in a tab sit on top of it. */
export const TAB_BAR_CONTENT = 81

export function tabBarHeight(safeBottom: number): number {
  return TAB_BAR_CONTENT + safeBottom
}

/**
 * How far the keyboard reaches above the tab bar: what a bottom bar inside a tab screen must
 * rise by to stay visible. `useKeyboardInset` is measured from the window's safe area.
 */
export function useKeyboardLiftInTab(): number {
  const { wide } = useWindow()
  return useKeyboard((inset) => Math.max(0, inset - (wide ? 0 : TAB_BAR_CONTENT)))
}

/** True while a docked keyboard is up; re-renders only when it shows or hides. */
export function useKeyboardUp(): boolean {
  return useKeyboard((inset) => inset > 0)
}

/**
 * The keyboard inset, mapped by `read`, re-rendering only when the mapped value changes.
 *
 * NitroUI 0.6.1 sends its last inset event as the keyboard finishes moving, sometimes before
 * UIKit has laid out the keyboard guide. The value then stays stale (the keyboard hidden, the
 * inset still at its height) until the next keyboard event. Re-reading shortly after the last
 * event picks up the settled value.
 */
export function useKeyboard<V extends number | boolean>(read: (inset: number) => V): V {
  const controller = useRootContext()
  const subscribe = useMemo(() => (onChange: () => void) => {
    let timers: ReturnType<typeof setTimeout>[] = []
    const sub = controller.addOnKeyboardInsetChangedListener(() => {
      onChange()
      for (const id of timers) clearTimeout(id)
      timers = [setTimeout(onChange, 80), setTimeout(onChange, 300), setTimeout(onChange, 700)]
    })
    return () => {
      for (const id of timers) clearTimeout(id)
      sub.remove()
    }
  }, [controller])
  return useSyncExternalStore(subscribe, () => read(controller.keyboardInset))
}

/**
 * While the keyboard is up, covers the content below an input: a tap anywhere there closes the
 * keyboard (and does nothing else), the way native apps behave. Not mounted otherwise.
 */
export function KeyboardDismissLayer() {
  const up = useKeyboardUp()
  const tap = useMemo(() => {
    const r = new TapGestureRecognizer()
    r.onTap = () => void Keyboard.dismiss({ animated: true })
    return r
  }, [])
  const pan = useMemo(() => {
    const r = new PanGestureRecognizer()
    r.onPan = (g) => { if (g.state === GestureRecognizerState.Began) void Keyboard.dismiss({ animated: true }) }
    return r
  }, [])
  if (!up) return null
  return <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} gestureRecognizers={[tap, pan]} />
}

/**
 * A stepped slider: a rounded track filled to a round knob, a dot per step. Tap a step or drag the
 * knob; it reports each new step once (with a tick of haptics), never every pixel.
 */
export function StepSlider({ count, index, onChange, leading, trailing }: {
  count: number
  index: number
  onChange: (index: number) => void
  leading?: ReactNode
  trailing?: ReactNode
}) {
  const t = useTheme()
  const live = useRef({ index, onChange, start: index })
  live.current.index = index
  live.current.onChange = onChange
  const pan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.onPan = (r, v) => {
      const s = live.current
      if (r.state === GestureRecognizerState.Began) s.start = s.index
      if (r.state !== GestureRecognizerState.Began && r.state !== GestureRecognizerState.Changed) return
      const width = v.getFrame().width
      if (width <= 0) return
      const step = width / (count - 1)
      const next = Math.max(0, Math.min(count - 1, s.start + Math.round(r.translation(v).x / step)))
      if (next !== s.index) {
        feel('selection')
        s.index = next
        s.onChange(next)
      }
    }
    return p
  }, [count])
  const pct = (index / (count - 1)) * 100
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {leading}
      <View gestureRecognizers={[pan]} layout={{ flex: 1, height: 40, justifyContent: 'center' }}>
        <View layout={{ height: 6 }} style={{ background: t.selected, cornerRadius: 3 }}>
          <View layout={{ height: 6, width: `${pct}%` as `${number}%` }} style={{ background: t.primary, cornerRadius: 3 }} />
        </View>
        <View layout={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
          {Array.from({ length: count }, (_, i) => (
            <Pressable key={i} onPress={() => { if (i !== live.current.index) { feel('selection'); onChange(i) } }} pressScale={1}
              layout={{ flex: 1, alignItems: i === 0 ? 'flex-start' : i === count - 1 ? 'flex-end' : 'center', justifyContent: 'center' }}>
              <View layout={{ width: 4, height: 4, marginHorizontal: 1 }} style={{ background: i <= index ? t.onPrimary : t.muted, cornerRadius: 2 }} />
            </Pressable>
          ))}
        </View>
        <View isUserInteractionEnabled={false} layout={{ position: 'absolute', left: `${pct}%` as `${number}%`, marginLeft: -13, width: 26, height: 26 }}
          style={{ background: '#ffffff', cornerRadius: 13, boxShadow: [{ offsetX: 0, offsetY: 2, blurRadius: 6, color: '#00000040' }] }} />
      </View>
      {trailing}
    </View>
  )
}

/**
 * A floating "Today" pill over the bottom of a day screen, shown once I've moved off today. It
 * floats (absolute), so showing or hiding it never moves the content under it.
 */
export function TodayPill({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme()
  return (
    <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' }}>
      <Pressable
        onPress={onPress}
        haptic="light"
        pressScale={0.92}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 20 }}
        style={{ background: t.foreground, cornerRadius: 24, boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, color: t.dark ? '#00000066' : '#0000001f' }] }}
      >
        <Icon name="calendar-event" size={20} color={t.screen} />
        <T size="footnote" weight="semibold" color={t.screen}>{label}</T>
      </Pressable>
    </View>
  )
}
