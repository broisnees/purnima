import { Image } from 'nitro-ui-renderer'
import type { Image as Decoded, ImageLoader } from 'nitro-ui-renderer/hybrids'
import { createContext, useContext, useSyncExternalStore } from 'react'
import { SheetSettled } from './Sheet'
import hAlarm from '../assets/icons/huge/alarm.svg'
import hArrowLeft from '../assets/icons/huge/arrow-left.svg'
import hArrowUp from '../assets/icons/huge/arrow-up.svg'
import hArrowsExchange from '../assets/icons/huge/arrows-exchange.svg'
import hBalloon from '../assets/icons/huge/balloon.svg'
import hBarbell from '../assets/icons/huge/barbell.svg'
import hBatteryCharging from '../assets/icons/huge/battery-charging.svg'
import hBeach from '../assets/icons/huge/beach.svg'
import hBed from '../assets/icons/huge/bed.svg'
import hBell from '../assets/icons/huge/bell.svg'
import hBellRinging from '../assets/icons/huge/bell-ringing.svg'
import hBook from '../assets/icons/huge/book.svg'
import hBow from '../assets/icons/huge/bow.svg'
import hBriefcase from '../assets/icons/huge/briefcase.svg'
import hBuilding from '../assets/icons/huge/building.svg'
import hBuildingBank from '../assets/icons/huge/building-bank.svg'
import hBuildingCommunity from '../assets/icons/huge/building-community.svg'
import hCake from '../assets/icons/huge/cake.svg'
import hCalendar from '../assets/icons/huge/calendar.svg'
import hCalendarEvent from '../assets/icons/huge/calendar-event.svg'
import hCalendarTime from '../assets/icons/huge/calendar-time.svg'
import hCheck from '../assets/icons/huge/check.svg'
import hChevronDown from '../assets/icons/huge/chevron-down.svg'
import hChevronLeft from '../assets/icons/huge/chevron-left.svg'
import hChevronRight from '../assets/icons/huge/chevron-right.svg'
import hChristmasTree from '../assets/icons/huge/christmas-tree.svg'
import hCircle from '../assets/icons/huge/circle.svg'
import hCircleCheck from '../assets/icons/huge/circle-check.svg'
import hClock from '../assets/icons/huge/clock.svg'
import hCloud from '../assets/icons/huge/cloud.svg'
import hCloudDownload from '../assets/icons/huge/cloud-download.svg'
import hCloudFog from '../assets/icons/huge/cloud-fog.svg'
import hCloudRain from '../assets/icons/huge/cloud-rain.svg'
import hCloudSnow from '../assets/icons/huge/cloud-snow.svg'
import hCloudStorm from '../assets/icons/huge/cloud-storm.svg'
import hCoffee from '../assets/icons/huge/coffee.svg'
import hConfetti from '../assets/icons/huge/confetti.svg'
import hCrown from '../assets/icons/huge/crown.svg'
import hDatabase from '../assets/icons/huge/database.svg'
import hDotsVertical from '../assets/icons/huge/dots-vertical.svg'
import hDroplet from '../assets/icons/huge/droplet.svg'
import hEgg from '../assets/icons/huge/egg.svg'
import hFeather from '../assets/icons/huge/feather.svg'
import hFlag from '../assets/icons/huge/flag.svg'
import hFlame from '../assets/icons/huge/flame.svg'
import hFlower from '../assets/icons/huge/flower.svg'
import hFriends from '../assets/icons/huge/friends.svg'
import hGhost2 from '../assets/icons/huge/ghost-2.svg'
import hGift from '../assets/icons/huge/gift.svg'
import hHeart from '../assets/icons/huge/heart.svg'
import hHeartHandshake from '../assets/icons/huge/heart-handshake.svg'
import hInfoCircle from '../assets/icons/huge/info-circle.svg'
import hLanguage from '../assets/icons/huge/language.svg'
import hLayoutGrid from '../assets/icons/huge/layout-grid.svg'
import hLayoutList from '../assets/icons/huge/layout-list.svg'
import hLeaf from '../assets/icons/huge/leaf.svg'
import hLink from '../assets/icons/huge/link.svg'
import hListCheck from '../assets/icons/huge/list-check.svg'
import hMask from '../assets/icons/huge/mask.svg'
import hMoon from '../assets/icons/huge/moon.svg'
import hMoonStars from '../assets/icons/huge/moon-stars.svg'
import hMountain from '../assets/icons/huge/mountain.svg'
import hMusic from '../assets/icons/huge/music.svg'
import hPalette from '../assets/icons/huge/palette.svg'
import hPencil from '../assets/icons/huge/pencil.svg'
import hPlane from '../assets/icons/huge/plane.svg'
import hPlant from '../assets/icons/huge/plant.svg'
import hPlant2 from '../assets/icons/huge/plant-2.svg'
import hPlus from '../assets/icons/huge/plus.svg'
import hMinus from '../assets/icons/huge/minus.svg'
import hRefresh from '../assets/icons/huge/refresh.svg'
import hPumpkinScary from '../assets/icons/huge/pumpkin-scary.svg'
import hRepeat from '../assets/icons/huge/repeat.svg'
import hRun from '../assets/icons/huge/run.svg'
import hSchool from '../assets/icons/huge/school.svg'
import hSearch from '../assets/icons/huge/search.svg'
import hSeedling from '../assets/icons/huge/seedling.svg'
import hSettings from '../assets/icons/huge/settings.svg'
import hSnowflake from '../assets/icons/huge/snowflake.svg'
import hSparkles from '../assets/icons/huge/sparkles.svg'
import hStar from '../assets/icons/huge/star.svg'
import hSun from '../assets/icons/huge/sun.svg'
import hSunHigh from '../assets/icons/huge/sun-high.svg'
import hSunrise from '../assets/icons/huge/sunrise.svg'
import hSunset from '../assets/icons/huge/sunset.svg'
import hTemperature from '../assets/icons/huge/temperature.svg'
import hTextSize from '../assets/icons/huge/text-size.svg'
import hTools from '../assets/icons/huge/tools.svg'
import hTrash from '../assets/icons/huge/trash.svg'
import hTrophy from '../assets/icons/huge/trophy.svg'
import hUsers from '../assets/icons/huge/users.svg'
import hWind from '../assets/icons/huge/wind.svg'
import hWorld from '../assets/icons/huge/world.svg'
import hX from '../assets/icons/huge/x.svg'
import hYoga from '../assets/icons/huge/yoga.svg'
import hKite from '../assets/icons/huge/kite.svg'
import hHorse from '../assets/icons/huge/horse.svg'
import hCoins from '../assets/icons/huge/coins.svg'
import hWheat from '../assets/icons/huge/wheat.svg'
import hSoup from '../assets/icons/huge/soup.svg'
import hShirt from '../assets/icons/huge/shirt.svg'
import hWriting from '../assets/icons/huge/writing.svg'
import hBuildingPavilion from '../assets/icons/huge/building-pavilion.svg'
import hCertificate from '../assets/icons/huge/certificate.svg'
import hBallFootball from '../assets/icons/huge/ball-football.svg'
import hBus from '../assets/icons/huge/bus.svg'
import hStethoscope from '../assets/icons/huge/stethoscope.svg'
import hPray from '../assets/icons/huge/pray.svg'
import alarm from '../assets/icons/alarm.svg'
import arrowLeft from '../assets/icons/arrow-left.svg'
import arrowUp from '../assets/icons/arrow-up.svg'
import arrowsExchange from '../assets/icons/arrows-exchange.svg'
import barbell from '../assets/icons/barbell.svg'
import batteryCharging from '../assets/icons/battery-charging.svg'
import beach from '../assets/icons/beach.svg'
import bed from '../assets/icons/bed.svg'
import bell from '../assets/icons/bell.svg'
import bellFilled from '../assets/icons/bell-filled.svg'
import bellRinging from '../assets/icons/bell-ringing.svg'
import book from '../assets/icons/book.svg'
import briefcase from '../assets/icons/briefcase.svg'
import building from '../assets/icons/building.svg'
import buildingBank from '../assets/icons/building-bank.svg'
import buildingCommunity from '../assets/icons/building-community.svg'
import cake from '../assets/icons/cake.svg'
import calendar from '../assets/icons/calendar.svg'
import calendarEvent from '../assets/icons/calendar-event.svg'
import calendarFilled from '../assets/icons/calendar-filled.svg'
import calendarTime from '../assets/icons/calendar-time.svg'
import check from '../assets/icons/check.svg'
import chevronDown from '../assets/icons/chevron-down.svg'
import chevronLeft from '../assets/icons/chevron-left.svg'
import chevronRight from '../assets/icons/chevron-right.svg'
import circle from '../assets/icons/circle.svg'
import circleCheck from '../assets/icons/circle-check.svg'
import clock from '../assets/icons/clock.svg'
import cloudDownload from '../assets/icons/cloud-download.svg'
import coffee from '../assets/icons/coffee.svg'
import confetti from '../assets/icons/confetti.svg'
import database from '../assets/icons/database.svg'
import dotsVertical from '../assets/icons/dots-vertical.svg'
import flag from '../assets/icons/flag.svg'
import friends from '../assets/icons/friends.svg'
import gift from '../assets/icons/gift.svg'
import heart from '../assets/icons/heart.svg'
import infoCircle from '../assets/icons/info-circle.svg'
import language from '../assets/icons/language.svg'
import layoutGrid from '../assets/icons/layout-grid.svg'
import layoutList from '../assets/icons/layout-list.svg'
import listCheck from '../assets/icons/list-check.svg'
import moon from '../assets/icons/moon.svg'
import moonStars from '../assets/icons/moon-stars.svg'
import music from '../assets/icons/music.svg'
import pencil from '../assets/icons/pencil.svg'
import plane from '../assets/icons/plane.svg'
import plus from '../assets/icons/plus.svg'
import minus from '../assets/icons/minus.svg'
import refreshIcon from '../assets/icons/refresh.svg'
import repeat from '../assets/icons/repeat.svg'
import run from '../assets/icons/run.svg'
import school from '../assets/icons/school.svg'
import search from '../assets/icons/search.svg'
import settings from '../assets/icons/settings.svg'
import sparkles from '../assets/icons/sparkles.svg'
import star from '../assets/icons/star.svg'
import sun from '../assets/icons/sun.svg'
import sunrise from '../assets/icons/sunrise.svg'
import tools from '../assets/icons/tools.svg'
import trash from '../assets/icons/trash.svg'
import trophy from '../assets/icons/trophy.svg'
import users from '../assets/icons/users.svg'
import world from '../assets/icons/world.svg'
import x from '../assets/icons/x.svg'
import christmasTree from '../assets/icons/christmas-tree.svg'
import snowflake from '../assets/icons/snowflake.svg'
import palette from '../assets/icons/palette.svg'
import candle from '../assets/icons/candle.svg'
import flame from '../assets/icons/flame.svg'
import feather from '../assets/icons/feather.svg'
import dogIcon from '../assets/icons/dog.svg'
import mountain from '../assets/icons/mountain.svg'
import heartHandshake from '../assets/icons/heart-handshake.svg'
import sunHigh from '../assets/icons/sun-high.svg'
import omIcon from '../assets/icons/om.svg'
import plantIcon from '../assets/icons/plant.svg'
import plant2 from '../assets/icons/plant-2.svg'
import flowerIcon from '../assets/icons/flower.svg'
import trident from '../assets/icons/trident.svg'
import maskIcon from '../assets/icons/mask.svg'
import bowIcon from '../assets/icons/bow.svg'
import droplet from '../assets/icons/droplet.svg'
import crownIcon from '../assets/icons/crown.svg'
import seedling from '../assets/icons/seedling.svg'
import leafIcon from '../assets/icons/leaf.svg'
import yoga from '../assets/icons/yoga.svg'
import snowman from '../assets/icons/snowman.svg'
import balloon from '../assets/icons/balloon.svg'
import link from '../assets/icons/link.svg'
import cloudIcon from '../assets/icons/cloud.svg'
import cloudRainIcon from '../assets/icons/cloud-rain.svg'
import cloudSnowIcon from '../assets/icons/cloud-snow.svg'
import cloudStormIcon from '../assets/icons/cloud-storm.svg'
import cloudFogIcon from '../assets/icons/cloud-fog.svg'
import windIcon from '../assets/icons/wind.svg'
import temperatureIcon from '../assets/icons/temperature.svg'
import sunsetIcon from '../assets/icons/sunset.svg'

import heartFillIcon from '../assets/icons/heart-fill.svg'
import starFillIcon from '../assets/icons/star-fill.svg'
import eggFillIcon from '../assets/icons/egg-fill.svg'
import ghost2FillIcon from '../assets/icons/ghost-2-fill.svg'
import flowerFillIcon from '../assets/icons/flower-fill.svg'
import dropletFillIcon from '../assets/icons/droplet-fill.svg'
import balloonFillIcon from '../assets/icons/balloon-fill.svg'
import butterflyFillIcon from '../assets/icons/butterfly-fill.svg'
import leafFillIcon from '../assets/icons/leaf-fill.svg'
import candleFillIcon from '../assets/icons/candle-fill.svg'
import sparklesFillIcon from '../assets/icons/sparkles-fill.svg'
import giftFillIcon from '../assets/icons/gift-fill.svg'
import sunFillIcon from '../assets/icons/sun-fill.svg'
import moonFillIcon from '../assets/icons/moon-fill.svg'
import batIcon from '../assets/icons/bat.svg'
import pumpkinScaryIcon from '../assets/icons/pumpkin-scary.svg'
import ghost2Icon from '../assets/icons/ghost-2.svg'
import eggIcon from '../assets/icons/egg.svg'
import butterflyIcon from '../assets/icons/butterfly.svg'

import kiteIcon from '../assets/icons/kite.svg'
import horseIcon from '../assets/icons/horse.svg'
import coinsIcon from '../assets/icons/coins.svg'
import wheatIcon from '../assets/icons/wheat.svg'
import soupIcon from '../assets/icons/soup.svg'
import prayIcon from '../assets/icons/pray.svg'
import shirtIcon from '../assets/icons/shirt.svg'
import writingIcon from '../assets/icons/writing.svg'
import buildingPavilionIcon from '../assets/icons/building-pavilion.svg'
import certificateIcon from '../assets/icons/certificate.svg'
import ballFootballIcon from '../assets/icons/ball-football.svg'
import busIcon from '../assets/icons/bus.svg'
import stethoscopeIcon from '../assets/icons/stethoscope.svg'
import diyoIcon from '../assets/icons/diyo.svg'
import cowIcon from '../assets/icons/cow.svg'
import snakeIcon from '../assets/icons/snake.svg'
import topiIcon from '../assets/icons/topi.svg'
import textSizeIcon from '../assets/icons/text-size.svg'

/** Tabler icons (MIT), stroked at 1.8 like T3 Code's icon set. The kite, diyo, cow, snake and topi are my own, in the same style. */
const ICONS = {
  'kite': kiteIcon,
  'horse': horseIcon,
  'coins': coinsIcon,
  'wheat': wheatIcon,
  'soup': soupIcon,
  'pray': prayIcon,
  'shirt': shirtIcon,
  'writing': writingIcon,
  'building-pavilion': buildingPavilionIcon,
  'certificate': certificateIcon,
  'ball-football': ballFootballIcon,
  'bus': busIcon,
  'stethoscope': stethoscopeIcon,
  'diyo': diyoIcon,
  'cow': cowIcon,
  'snake': snakeIcon,
  'topi': topiIcon,
  'text-size': textSizeIcon,
  'heart-fill': heartFillIcon,
  'star-fill': starFillIcon,
  'egg-fill': eggFillIcon,
  'ghost-2-fill': ghost2FillIcon,
  'flower-fill': flowerFillIcon,
  'droplet-fill': dropletFillIcon,
  'balloon-fill': balloonFillIcon,
  'butterfly-fill': butterflyFillIcon,
  'leaf-fill': leafFillIcon,
  'candle-fill': candleFillIcon,
  'sparkles-fill': sparklesFillIcon,
  'gift-fill': giftFillIcon,
  'sun-fill': sunFillIcon,
  'moon-fill': moonFillIcon,
  'bat': batIcon,
  'pumpkin-scary': pumpkinScaryIcon,
  'ghost-2': ghost2Icon,
  'egg': eggIcon,
  'butterfly': butterflyIcon,
  'alarm': alarm,
  'arrow-left': arrowLeft,
  'arrow-up': arrowUp,
  'arrows-exchange': arrowsExchange,
  'barbell': barbell,
  'battery-charging': batteryCharging,
  'beach': beach,
  'bed': bed,
  'bell': bell,
  'bell-filled': bellFilled,
  'bell-ringing': bellRinging,
  'book': book,
  'briefcase': briefcase,
  'building': building,
  'building-bank': buildingBank,
  'building-community': buildingCommunity,
  'cake': cake,
  'calendar': calendar,
  'calendar-event': calendarEvent,
  'calendar-filled': calendarFilled,
  'calendar-time': calendarTime,
  'check': check,
  'chevron-down': chevronDown,
  'chevron-left': chevronLeft,
  'chevron-right': chevronRight,
  'circle': circle,
  'circle-check': circleCheck,
  'clock': clock,
  'cloud-download': cloudDownload,
  'coffee': coffee,
  'confetti': confetti,
  'database': database,
  'dots-vertical': dotsVertical,
  'flag': flag,
  'friends': friends,
  'gift': gift,
  'heart': heart,
  'info-circle': infoCircle,
  'language': language,
  'layout-grid': layoutGrid,
  'layout-list': layoutList,
  'list-check': listCheck,
  'moon': moon,
  'moon-stars': moonStars,
  'music': music,
  'pencil': pencil,
  'plane': plane,
  'plus': plus,
  'minus': minus,
  'refresh': refreshIcon,
  'repeat': repeat,
  'run': run,
  'school': school,
  'search': search,
  'settings': settings,
  'sparkles': sparkles,
  'star': star,
  'sun': sun,
  'sunrise': sunrise,
  'tools': tools,
  'trash': trash,
  'trophy': trophy,
  'users': users,
  'world': world,
  'x': x,
  'christmas-tree': christmasTree,
  'snowflake': snowflake,
  'palette': palette,
  'candle': candle,
  'flame': flame,
  'feather': feather,
  'dog': dogIcon,
  'mountain': mountain,
  'heart-handshake': heartHandshake,
  'sun-high': sunHigh,
  'om': omIcon,
  'plant': plantIcon,
  'plant-2': plant2,
  'flower': flowerIcon,
  'trident': trident,
  'mask': maskIcon,
  'bow': bowIcon,
  'droplet': droplet,
  'crown': crownIcon,
  'seedling': seedling,
  'leaf': leafIcon,
  'yoga': yoga,
  'snowman': snowman,
  'balloon': balloon,
  'link': link,
  'cloud': cloudIcon,
  'cloud-rain': cloudRainIcon,
  'cloud-snow': cloudSnowIcon,
  'cloud-storm': cloudStormIcon,
  'cloud-fog': cloudFogIcon,
  'wind': windIcon,
  'temperature': temperatureIcon,
  'sunset': sunsetIcon,
} as const

export type IconName = keyof typeof ICONS

/** Hugeicons (free, stroke rounded, MIT) for the names it covers; the rest keep their Tabler drawing. */
const HUGE: Partial<Record<keyof typeof ICONS, typeof ICONS[keyof typeof ICONS]>> = {
  'alarm': hAlarm,
  'arrow-left': hArrowLeft,
  'arrow-up': hArrowUp,
  'arrows-exchange': hArrowsExchange,
  'balloon': hBalloon,
  'barbell': hBarbell,
  'battery-charging': hBatteryCharging,
  'beach': hBeach,
  'bed': hBed,
  'bell': hBell,
  'bell-ringing': hBellRinging,
  'book': hBook,
  'bow': hBow,
  'briefcase': hBriefcase,
  'building': hBuilding,
  'building-bank': hBuildingBank,
  'building-community': hBuildingCommunity,
  'cake': hCake,
  'calendar': hCalendar,
  'calendar-event': hCalendarEvent,
  'calendar-time': hCalendarTime,
  'check': hCheck,
  'chevron-down': hChevronDown,
  'chevron-left': hChevronLeft,
  'chevron-right': hChevronRight,
  'christmas-tree': hChristmasTree,
  'circle': hCircle,
  'circle-check': hCircleCheck,
  'clock': hClock,
  'cloud': hCloud,
  'cloud-download': hCloudDownload,
  'cloud-fog': hCloudFog,
  'cloud-rain': hCloudRain,
  'cloud-snow': hCloudSnow,
  'cloud-storm': hCloudStorm,
  'coffee': hCoffee,
  'confetti': hConfetti,
  'crown': hCrown,
  'database': hDatabase,
  'dots-vertical': hDotsVertical,
  'droplet': hDroplet,
  'egg': hEgg,
  'feather': hFeather,
  'flag': hFlag,
  'flame': hFlame,
  'flower': hFlower,
  'friends': hFriends,
  'ghost-2': hGhost2,
  'gift': hGift,
  'heart': hHeart,
  'heart-handshake': hHeartHandshake,
  'info-circle': hInfoCircle,
  'language': hLanguage,
  'layout-grid': hLayoutGrid,
  'layout-list': hLayoutList,
  'leaf': hLeaf,
  'link': hLink,
  'list-check': hListCheck,
  'mask': hMask,
  'moon': hMoon,
  'moon-stars': hMoonStars,
  'mountain': hMountain,
  'music': hMusic,
  'palette': hPalette,
  'pencil': hPencil,
  'plane': hPlane,
  'plant': hPlant,
  'plant-2': hPlant2,
  'plus': hPlus,
  'minus': hMinus,
  'refresh': hRefresh,
  'pumpkin-scary': hPumpkinScary,
  'repeat': hRepeat,
  'run': hRun,
  'school': hSchool,
  'search': hSearch,
  'seedling': hSeedling,
  'settings': hSettings,
  'snowflake': hSnowflake,
  'sparkles': hSparkles,
  'star': hStar,
  'sun': hSun,
  'sun-high': hSunHigh,
  'sunrise': hSunrise,
  'sunset': hSunset,
  'temperature': hTemperature,
  'text-size': hTextSize,
  'tools': hTools,
  'trash': hTrash,
  'trophy': hTrophy,
  'users': hUsers,
  'wind': hWind,
  'world': hWorld,
  'x': hX,
  'yoga': hYoga,
  'kite': hKite,
  'horse': hHorse,
  'coins': hCoins,
  'wheat': hWheat,
  'soup': hSoup,
  'shirt': hShirt,
  'writing': hWriting,
  'building-pavilion': hBuildingPavilion,
  'certificate': hCertificate,
  'ball-football': hBallFootball,
  'bus': hBus,
  'stethoscope': hStethoscope,
  'pray': hPray,
}

export type IconSet = 'tabler' | 'huge'

/** The chosen icon set, provided from the settings in App (a context, so memoized rows still update). */
export const IconSetContext = createContext<IconSet>('tabler')

/** A server-sent icon name, or the fallback when this build does not ship it. */
export function iconOr(name: string | undefined, fallback: IconName = 'calendar-event'): IconName {
  return name !== undefined && name in ICONS ? (name as IconName) : fallback
}

/*
 * On Android an Image given a loader decodes only once the view reports itself visible, and it
 * re-checks only on scroll or layout. A view that slides in (a sheet, a pushed screen, the month
 * swipe) never re-checks, so its icon stayed blank. Icons are vector drawables, so I decode each
 * set once and hand the view the decoded image, which it draws straight away at any size.
 */
const decoded = new Map<ImageLoader, Decoded>()
const started = new Set<IconSet>()
let version = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const readVersion = () => version

export function preloadIcons(set: IconSet) {
  if (started.has(set)) return
  started.add(set)
  const loaders = Object.values(set === 'huge' ? HUGE : ICONS) as ImageLoader[]
  void Promise.all(loaders.map((l) => l.loadImage().then((img) => { decoded.set(l, img) }, () => {}))).then(() => {
    version++
    for (const fn of listeners) fn()
  })
}

/** The Icon size setting as a factor. */
export const IconScaleContext = createContext(1)

/** An icon's drawn size after the Icon size setting. */
export function useIconSize(base: number): number {
  return Math.round(base * useContext(IconScaleContext))
}

/** Sized by the Icon size setting alone, so larger text does not swell the icons with it. */
export function Icon({ name, size: base = 26, color }: { name: IconName; size?: number; color: string }) {
  const set = useContext(IconSetContext)
  const size = useIconSize(base)
  const settled = useContext(SheetSettled)
  const ready = useSyncExternalStore(subscribe, readVersion)
  const loader = set === 'huge' ? (HUGE[name] ?? ICONS[name]) : ICONS[name]
  const image = (ready >= 0 ? decoded.get(loader) : undefined) ?? loader
  return <Image key={settled} image={image} resizeMode="contain" layout={{ width: size, height: size }} style={{ tintColor: color }} />
}
