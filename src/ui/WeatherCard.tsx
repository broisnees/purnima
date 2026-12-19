import { useEffect } from 'react'
import { View } from 'nitro-ui-renderer'
import { localSunriseMs, localSunsetMs } from '../lib/astro'
import { todayDay } from '../lib/bs'
import { formatTime } from '../lib/format'
import { digits, relativeDays, relativeMinutes, tr, type Lang } from '../lib/i18n'
import {
  WEATHER_FRESH_MS, askLocation, getWeather, refresh, setWeatherLang, useWeather, weatherIcon, weatherLabel,
} from '../state/weather'
import { Icon, type IconName } from './Icon'
import { Pressable } from './Pressable'
import { IconButton } from './components'
import { presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

const deg = (n: number, lang: Lang) => `${digits(Math.round(n), lang)}°`

function forecastAge(at: number, lang: Lang): string {
  const mins = Math.max(0, Math.floor((Date.now() - at) / 60_000))
  if (mins < 1) return tr('justNow', lang).toLowerCase()
  if (mins < 24 * 60) return relativeMinutes(-mins, lang)
  const days = Math.floor(mins / (24 * 60))
  return relativeDays(-days, lang)
}

/**
 * Local weather card. With no location yet it is one quiet row that asks; the permission
 * prompt appears only after that tap. Draws from the cached forecast, so mounting costs nothing
 * but a freshness check. When offline, shows the cached forecast with its age or a calm offline row.
 */
export function WeatherCard({ lang, radius = 20 }: { lang: Lang; radius?: number }) {
  const t = useTheme()
  const w = useWeather()
  // Inside a grouped frame it takes the card colour, like the tithi card beside it.
  const inner = radius !== 20

  useEffect(() => {
    setWeatherLang(lang)
    void refresh(lang)
  }, [lang])

  if (!w.enabled) return null

  const f = w.forecast
  if (w.coords === null || f === null) {
    const text = w.busy
      ? tr('weatherLoading', lang)
      : w.offline
        ? tr('weatherOfflineHint', lang)
        : w.denied
          ? tr('weatherDenied', lang)
          : w.coords !== null
            ? tr('weatherOfflineHint', lang)
            : tr('weatherUseLocation', lang)
    return (
      <Pressable onPress={() => { if (w.coords === null) void askLocation(lang); else void refresh(lang, true) }} haptic="light" pressScale={0.98}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16 }}
        style={{ background: inner ? t.card : t.groupedCard, cornerRadius: radius }}>
        <Icon name="cloud" size={16} color={t.iconMuted} />
        <T size="sm" weight="semibold" color={t.secondary} numberOfLines={1}>{tr('weather', lang)}</T>
        <T size="sm" color={t.secondary} numberOfLines={1} layout={{ flex: 1 }}>{`· ${text}`}</T>
        {!w.busy && <Icon name="chevron-right" size={16} color={t.iconMuted} />}
      </Pressable>
    )
  }

  const label = weatherLabel(f.code, f.isDay, lang)
  const today = todayDay()
  const age = forecastAge(f.at, lang)
  const stale = Date.now() - f.at >= WEATHER_FRESH_MS
  // Always say how old the numbers are, so nothing passes as live when it isn't.
  const statusTag = w.busy
    ? tr('weatherLoading', lang)
    : w.offline
      ? `${tr('weatherOffline', lang)} · ${age}`
      : tr('weatherUpdated', lang, age)
  return (
    <View layout={{ padding: 16, gap: 12 }} style={{ background: inner ? t.card : t.groupedCard, cornerRadius: radius }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="world" size={16} color={t.iconMuted} />
        <T size="caption" weight="semibold" color={t.secondary} numberOfLines={1} layout={{ flex: 1 }}>
          {w.place !== '' ? `${tr('weather', lang)} · ${w.place}` : tr('weather', lang)}
        </T>
        <T size="caption" color={w.offline ? t.warning : stale ? t.secondary : t.muted} numberOfLines={1}>{statusTag}</T>
        {/* Refresh now: location and forecast. A sibling of the card's tap, dimmed while it runs. */}
        <View style={{ opacity: w.busy ? 0.4 : 1 }}>
          <IconButton icon="refresh" size={32} iconSize={16} color={t.secondary} background={inner ? t.groupedCard : t.card} onPress={() => { if (!w.busy) void refresh(lang, true) }} />
        </View>
      </View>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name={weatherIcon(f.code, f.isDay)} size={36} color={t.foreground} />
        <T size={34} weight="bold" color={t.foreground} numberOfLines={1}>{deg(f.temp, lang)}</T>
        <View layout={{ flex: 1, gap: 2 }}>
          <T weight="semibold" color={t.foreground} numberOfLines={1}>{label}</T>
          <T size="caption" color={t.secondary} numberOfLines={1}>
            {`${tr('weatherHigh', lang)} ${deg(f.max, lang)} · ${tr('weatherLow', lang)} ${deg(f.min, lang)}`}
          </T>
        </View>
      </View>
      <View layout={{ flexDirection: 'row', gap: 8 }}>
        <Cell icon="temperature" label={tr('weatherFeels', lang)} value={deg(f.feels, lang)} />
        <Cell icon="droplet" label={tr('weatherHumidity', lang)} value={`${digits(Math.round(f.humidity), lang)}%`} />
        <Cell icon="wind" label={tr('weatherWind', lang)} value={`${digits(Math.round(f.wind), lang)} km/h`} />
      </View>
      {/* The same sunrise and sunset as the Sun card (computed for Kathmandu), so the two never disagree. */}
      <View layout={{ flexDirection: 'row', gap: 8 }}>
        <Cell icon="sunrise" label={tr('sunrise', lang)} value={formatTime(localSunriseMs(today), lang)} />
        <Cell icon="sunset" label={tr('sunset', lang)} value={formatTime(localSunsetMs(today), lang)} />
        <Cell icon="sun-high" label={f.uvMax !== undefined ? `UV · ${tr('weatherHigh', lang)} ${digits(Math.round(f.uvMax), lang)}` : 'UV'} value={digits(Math.round(f.uv), lang)} />
      </View>
    </View>
  )
}

function Cell({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const t = useTheme()
  return (
    <View layout={{ flex: 1, paddingVertical: 10, paddingHorizontal: 10, gap: 2 }} style={{ background: t.card, cornerRadius: 14 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Icon name={icon} size={12} color={t.iconMuted} />
        <T size="caption" color={t.secondary} numberOfLines={1}>{label}</T>
      </View>
      <T weight="semibold" numberOfLines={1}>{value}</T>
    </View>
  )
}

/**
 * Weather as one slim row under the calendar header, on every view (Settings, Appearance turns it off).
 * Tapping it opens the full card in a sheet (or asks for location when there is none yet).
 */
export function WeatherChip({ lang }: { lang: Lang }) {
  const t = useTheme()
  const w = useWeather()
  useEffect(() => {
    setWeatherLang(lang)
    void refresh(lang)
  }, [lang])
  if (!w.enabled) return null
  const f = w.forecast
  const stale = f !== null && Date.now() - f.at >= WEATHER_FRESH_MS
  const ageNote = f !== null && (w.offline || stale)
    ? `${w.offline ? `${tr('weatherOffline', lang)} · ` : ''}${forecastAge(f.at, lang)}`
    : ''
  const emptyText = w.busy
    ? tr('weatherLoading', lang)
    : w.offline
      ? tr('weatherOfflineHint', lang)
      : w.denied
        ? tr('weatherDenied', lang)
        : w.coords !== null
          ? tr('weatherOfflineHint', lang)
          : tr('weatherUseLocation', lang)
  return (
    <Pressable onPress={() => presentSheet(<WeatherSheet lang={lang} />)} haptic="light" pressScale={0.98}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, minHeight: 40 }}
      style={{ background: t.groupedCard, cornerRadius: 12 }}>
      <Icon name={f !== null ? weatherIcon(f.code, f.isDay) : 'cloud'} size={18} color={t.icon} />
      {f !== null ? (
        <>
          <T size="sm" weight="semibold" color={t.foreground} numberOfLines={1}>{deg(f.temp, lang)}</T>
          <T size="sm" color={t.secondary} numberOfLines={1} layout={{ flex: 1 }}>
            {ageNote !== ''
              ? `${weatherLabel(f.code, f.isDay, lang)} · ${ageNote}`
              : `${weatherLabel(f.code, f.isDay, lang)} · ${tr('weatherHigh', lang)} ${deg(f.max, lang)} ${tr('weatherLow', lang)} ${deg(f.min, lang)}${w.place !== '' ? ` · ${w.place}` : ''}`}
          </T>
        </>
      ) : (
        <T size="sm" color={t.secondary} numberOfLines={1} layout={{ flex: 1 }}>
          {emptyText}
        </T>
      )}
      <Icon name="chevron-right" size={16} color={t.iconMuted} />
    </Pressable>
  )
}

function WeatherSheet({ lang }: { lang: Lang }) {
  // Opening the detail means I want current numbers: refresh anything over 30 minutes old.
  useEffect(() => {
    const f = getWeather().forecast
    if (f !== null && Date.now() - f.at > 30 * 60_000) void refresh(lang, true)
  }, [])
  return (
    <View layout={{ paddingHorizontal: 16, paddingBottom: 8 }}>
      <WeatherCard lang={lang} />
    </View>
  )
}
