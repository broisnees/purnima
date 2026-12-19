/**
 * A small icon for every computed festival and observance, keyed by festivalKey(en). Synced events
 * bring their own `icon`; anything unmapped falls back to a plain calendar mark.
 */

import { festivalKey, type Festival } from './festivals'
import { iconOr, type IconName } from '../ui/Icon'

const ICONS: Record<string, IconName> = {
  // Dashain: jamara sown, flowers brought in, the goddess, then tika.
  'ghatasthapana': 'plant',
  'fulpati': 'flower',
  'maha-ashtami': 'trident',
  'maha-navami': 'trident',
  'vijaya-dashami': 'plant-2',
  'dashain-ekadashi': 'plant-2',
  // Tihar: crows, dogs, lamps for Laxmi, Govardhan hill, then brothers and sisters.
  'kag-tihar': 'feather',
  'kukur-tihar': 'dog',
  'laxmi-puja': 'candle',
  'govardhan-puja': 'mountain',
  'bhai-tika': 'heart-handshake',
  'chhath-parva': 'sun-high',
  'holi-hills': 'palette',
  'holi-terai': 'palette',
  'buddha-jayanti': 'flower',
  'maha-shivaratri': 'flame',
  'janai-purnima': 'link',
  'gai-jatra': 'mask',
  'indra-jatra': 'mask',
  'ghode-jatra': 'trophy',
  'hartalika-teej': 'flower',
  'krishna-janmashtami': 'feather',
  'ram-navami': 'bow',
  'rishi-panchami': 'droplet',
  'basanta-panchami': 'book',
  'kojagrat-purnima': 'moon',
  'yomari-punhi': 'cake',
  'tamu-lhosar': 'confetti',
  'maghe-sankranti': 'sun',
  'nepali-new-year': 'sparkles',
  'new-year-ad': 'confetti',
  'christmas': 'christmas-tree',
  'prithvi-jayanti': 'crown',
  'labour-day': 'tools',
  'womens-day': 'flower',
  'kushe-aunsi-fathers-day': 'heart',
  'ropain-diwas': 'seedling',
  'ganatantra-diwas': 'flag',
  'loktantra-diwas': 'flag',
  'prajatantra-diwas': 'flag',
  'sambidhan-diwas': 'flag',
  'shahid-diwas': 'candle',
  // International observances.
  'valentines-day': 'heart',
  'earth-day': 'world',
  'international-everest-day': 'mountain',
  'world-environment-day': 'leaf',
  'international-yoga-day': 'yoga',
  'international-mountain-day': 'mountain',
}

export function festivalIcon(f: Festival): IconName {
  return iconOr(f.icon ?? ICONS[festivalKey(f.en)])
}
