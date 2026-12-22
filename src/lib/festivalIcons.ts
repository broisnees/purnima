/**
 * An icon that says what the day is. An event's own `icon` comes first, then the festival's by name
 * (festivalKey(en)), then a word in the title, which covers what schools and offices publish. Anything
 * else gets a plain calendar mark.
 */

import { festivalKey, type Festival } from './festivals'
import { iconOr, type IconName } from '../ui/Icon'

const ICONS: Record<string, IconName> = {
  // Dashain: jamara sown, flowers brought in, the goddess, then tika with jamara.
  'ghatasthapana': 'plant',
  'fulpati': 'flower',
  'maha-ashtami': 'trident',
  'maha-navami': 'trident',
  'vijaya-dashami': 'seedling',
  'dashain-ekadashi': 'seedling',
  // Tihar: crows, dogs, lamps for Laxmi, Govardhan hill, then brothers and sisters.
  'kag-tihar': 'feather',
  'kukur-tihar': 'dog',
  'laxmi-puja': 'diyo',
  'govardhan-puja': 'mountain',
  'bhai-tika': 'heart-handshake',
  'dhanteras': 'coins',
  'narak-chaturdashi': 'diyo',
  'goru-puja': 'cow',
  'mha-puja': 'diyo',
  'tihar-holiday': 'diyo',
  'dashain-holiday': 'kite',
  'chhath-parva': 'sun-high',
  'holi-hills': 'palette',
  'holi-terai': 'palette',
  'buddha-jayanti': 'flower',
  'maha-shivaratri': 'flame',
  'janai-purnima': 'link',
  'gai-jatra': 'cow',
  'indra-jatra': 'mask',
  'ghode-jatra': 'horse',
  'hartalika-teej': 'flower',
  'krishna-janmashtami': 'feather',
  'ram-navami': 'bow',
  'rishi-panchami': 'droplet',
  'basanta-panchami': 'book',
  'kojagrat-purnima': 'moon-fill',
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
  'raksha-bandhan': 'link',
  'kwati-punhi': 'soup',
  'nag-panchami': 'snake',
  'mata-tirtha-aunsi': 'heart',
  'bhoto-jatra': 'shirt',
  'biska-jatra': 'confetti',
  'gaura-parva': 'wheat',
  'jitiya-parva': 'heart',
  'nepal-sambat-new-year': 'sparkles',
  'vivah-panchami': 'bow',
  'gita-jayanti': 'book',
  'gorakhkali-puja': 'trident',
  // The Kirat festivals of the birds flying up and down the hills.
  'ubhauli-parva': 'feather',
  'udhauli-parva': 'feather',
  'jyapu-diwas': 'wheat',
  'dhanya-poornima': 'wheat',
  'chandi-purnima': 'moon-fill',
  'topi-day': 'topi',
  'national-poshak-day': 'shirt',
  'national-bhakka-day': 'soup',
  'kavi-shiromani-lekhnath-jayanti': 'writing',
  'araniko-memorial-day': 'building-pavilion',
  'nepal-astrology-council-establishment-day': 'star',
  'rashtriya-ekata-diwas': 'flag',
  // International observances.
  'international-migrants-day': 'plane',
  'world-meditation-day': 'yoga',
  'valentines-day': 'heart',
  'earth-day': 'world',
  'international-everest-day': 'mountain',
  'world-environment-day': 'leaf',
  'international-yoga-day': 'yoga',
  'international-mountain-day': 'mountain',
}

/** First match wins, so the narrow words come before the broad ones. Whole words in English; Nepali words take endings. */
const WORDS: readonly (readonly [RegExp, IconName])[] = [
  [/\bpradosh\b|प्रदोष/i, 'trident'],
  [/\b(ekadashi|vrata|brata)\b|एकादशी|व्रत/i, 'pray'],
  [/\b(lhosar|losar)\b|ल्होसार/i, 'confetti'],
  [/\bsankranti\b|सङ्क्रान्ति|संक्रान्ति/i, 'sun'],
  [/\bpurnima\b|पूर्णिमा/i, 'moon-fill'],
  [/\b(results?|report cards?)\b|नतिजा|परीक्षाफल/i, 'certificate'],
  [/\b(exams?|examinations?|tests?|terminal|assessments?)\b|परीक्षा/i, 'pencil'],
  [/\b(sports?|football|cricket|volleyball|tournament|games)\b|खेलकुद|प्रतियोगिता/i, 'ball-football'],
  [/\b(blood donation|health|medical|vaccin\w*)\b|स्वास्थ्य|रक्तदान/i, 'stethoscope'],
  [/\b(trip|tour|excursion|picnic|hike|hiking)\b|भ्रमण|वनभोज/i, 'bus'],
  [/\b(vacation|break|holidays?)\b|बिदा/i, 'beach'],
  [/\b(fees?|payment|dues|salary|tax)\b|शुल्क|तलब/i, 'coins'],
  [/\b(graduation|convocation|admissions?|orientation|enrol\w*|classes|semester)\b|दीक्षान्त|भर्ना|कक्षा/i, 'school'],
  [/\b(meeting|ptm|parents?|assembly|conference|seminar)\b|बैठक|अभिभावक|सम्मेलन/i, 'users'],
  [/\b(concert|dance|music|cultural)\b|साङ्गीतिक|सांस्कृतिक|नृत्य/i, 'music'],
  [/\b(workshop|training)\b|तालिम|कार्यशाला/i, 'tools'],
  [/\b(birthday|birth anniversary)\b|जन्मदिन/i, 'cake'],
  [/\b(anniversary|awards?|prize|annual day)\b|वार्षिकोत्सव|पुरस्कार/i, 'trophy'],
  [/\b(book|library|reading|literature)\b|पुस्तक|साहित्य/i, 'book'],
  [/\b(jayanti|puja|pooja)\b|जयन्ती|पूजा/i, 'pray'],
  [/\bjatra\b|जात्रा/i, 'confetti'],
  [/\b(republic|constitution|democracy|martyrs?)\b|गणतन्त्र|संविधान|शहीद/i, 'flag'],
]

// The same few hundred titles are asked for on every row and every scroll.
const found = new Map<string, IconName | undefined>()

function byTitle(f: Festival): IconName | undefined {
  const key = f.en + '\n' + f.ne
  if (!found.has(key)) {
    if (found.size >= 2000) found.clear()
    found.set(key, ICONS[festivalKey(f.en)] ?? WORDS.find(([re]) => re.test(f.en) || re.test(f.ne))?.[1])
  }
  return found.get(key)
}

export function festivalIcon(f: Festival): IconName {
  return iconOr(f.icon ?? byTitle(f))
}
