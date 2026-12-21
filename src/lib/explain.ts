/**
 * Short plain-language explainers for festivals, tithis and panchang terms, in English and Nepali.
 * Content only: screens look entries up by festivalKey(en), tithi index (0-29) or term key.
 */

import { festivalKey } from './festivals'
import type { Lang } from './i18n'

type Text = { en: string; ne: string }
type Fact = { label: Text; value: Text }

export interface Explainer {
  /** One line, at most about 90 characters: what it is. */
  readonly summary: Text
  /** 2 to 4 short paragraphs, plain language, each under about 320 characters. */
  readonly body: { en: string[]; ne: string[] }
  /** Optional practical facts shown as small rows. At most 4. */
  readonly facts?: readonly Fact[]
}

const t = (en: string, ne: string): Text => ({ en, ne })

const LABEL = {
  observed: t('Observed', 'मनाइने'),
  who: t('Observed by', 'मनाउने'),
  food: t('Food', 'खानेकुरा'),
  also: t('Also called', 'अर्को नाम'),
  where: t('Where', 'कहाँ'),
  marks: t('Marks', 'सम्झना'),
} as const

const f = (label: keyof typeof LABEL, en: string, ne: string): Fact => ({ label: LABEL[label], value: t(en, ne) })

function x(summary: Text, en: string[], ne: string[], facts?: Fact[]): Explainer {
  return facts ? { summary, body: { en, ne }, facts } : { summary, body: { en, ne } }
}

const DASHAIN = f('also', 'Part of Dashain', 'दशैंको एक दिन')
const TIHAR = f('also', 'Part of Tihar (Yamapanchak)', 'तिहार (यमपञ्चक) को एक दिन')


/** Every Ekadashi shares its meaning; `en` and `ne` add what is special about this one. */
function ekadashi(en?: string, ne?: string): Explainer {
  return x(
    t('A day of fasting and Vishnu worship on Ekadashi, the eleventh lunar day.', 'एकादशी, अर्थात् चान्द्र पक्षको एघारौं दिनमा व्रत र विष्णु पूजा गरिने दिन।'),
    [
      ...(en !== undefined ? [en] : []),
      'Ekadashi comes twice a month, on the eleventh day of each lunar fortnight. Devotees of Vishnu fast, some without grains and some without food at all, and break the fast on Dwadashi the next morning.',
      'Each of the year’s Ekadashis has its own name and story. The Tithi row shows the lunar month and fortnight of this one.',
    ],
    [
      ...(ne !== undefined ? [ne] : []),
      'एकादशी महिनामा दुई पटक, हरेक पक्षको एघारौं दिन पर्छ। विष्णुका भक्तहरू व्रत बस्छन्, कोही अन्न नखाई र कोही केही नखाई, र भोलिपल्ट बिहान द्वादशीमा व्रत तोड्छन्।',
      'वर्षका हरेक एकादशीको आफ्नै नाम र कथा छ। तिथि पङ्क्तिमा यसको चान्द्र महिना र पक्ष देखिन्छ।',
    ],
  )
}

/** Pradosh: Shiva worship at dusk on Trayodashi; `en` and `ne` add the weekday variant. */
function pradosh(en?: string, ne?: string): Explainer {
  return x(
    t('An evening fast for Shiva on Trayodashi, the thirteenth lunar day.', 'त्रयोदशी, अर्थात् चान्द्र पक्षको तेह्रौं दिन साँझ शिवका लागि बसिने व्रत।'),
    [
      ...(en !== undefined ? [en] : []),
      'Pradosh comes twice a month. Devotees fast through the day and worship Shiva at dusk, the pradosh time, when he is believed to be most easily pleased.',
    ],
    [
      ...(ne !== undefined ? [ne] : []),
      'प्रदोष महिनामा दुई पटक पर्छ। भक्तहरू दिनभर व्रत बस्छन् र साँझ प्रदोष कालमा शिवको पूजा गर्छन्, जुन बेला शिव छिटो प्रसन्न हुन्छन् भन्ने विश्वास छ।',
    ],
  )
}

/** Two dates for one Ekadashi: why the Smarta and Vaishnava fasts can differ. */
const TRADITION: Record<string, Text> = {
  Smarta: t(
    'This is the Smarta date, kept by most householders. When Ekadashi touches Dashami before dawn, Vaishnavas fast a day later, so the calendar lists both.',
    'यो स्मार्त मिति हो, जुन धेरैजसो गृहस्थले मान्छन्। बिहान सूर्योदयअघि एकादशीमा दशमी छोएमा वैष्णवहरू एक दिनपछि व्रत बस्छन्, त्यसैले पात्रोमा दुवै मिति राखिन्छ।',
  ),
  Vaishnava: t(
    'This is the Vaishnava date. Vaishnavas avoid an Ekadashi touched by Dashami before dawn and fast a day later, so the calendar lists both.',
    'यो वैष्णव मिति हो। वैष्णवहरू सूर्योदयअघि दशमी छोएको एकादशीमा व्रत नबसी एक दिनपछि बस्छन्, त्यसैले पात्रोमा दुवै मिति राखिन्छ।',
  ),
}

const BY_NAME: Record<string, Explainer> = {
  'Ram Navami': x(
    t('The birthday of Lord Ram, on the ninth day of the bright half of Chaitra.', 'चैत्र शुक्ल नवमीमा पर्ने भगवान् रामको जन्मदिन।'),
    [
      'Ram Navami celebrates the birth of Ram, the hero of the Ramayana. Many devotees fast for the day and visit Ram temples.',
      'Janakpur, home of Sita in the epic, draws large crowds. Elsewhere families hold a small puja at home and read or listen to the Ramayana.',
    ],
    [
      'रामनवमी रामायणका नायक रामको जन्मोत्सव हो। धेरै भक्तहरू यो दिन व्रत बस्छन् र राम मन्दिर जान्छन्।',
      'सीताको जन्मभूमि जनकपुरमा ठूलो भीड लाग्छ। अरू ठाउँमा घरमै सानो पूजा गरी रामायण पढ्ने वा सुन्ने चलन छ।',
    ],
    [f('observed', 'Chaitra Shukla Navami', 'चैत्र शुक्ल नवमी'), f('who', 'Hindus', 'हिन्दू')],
  ),

  'Buddha Jayanti': x(
    t('The full moon of Baisakh, honouring the birth, enlightenment and passing of the Buddha.', 'बुद्धको जन्म, बोधि प्राप्ति र महापरिनिर्वाण सम्झने वैशाख पूर्णिमा।'),
    [
      'Siddhartha Gautama, who became the Buddha, was born in Lumbini in present-day Nepal. Buddhists remember his birth, his enlightenment and his passing on this one full moon.',
      'People visit stupas and monasteries such as Swayambhu, Boudha and Lumbini, light butter lamps, give alms and listen to teachings. Many keep the day quiet and vegetarian.',
    ],
    [
      'बुद्ध बनेका सिद्धार्थ गौतमको जन्म हालको नेपालको लुम्बिनीमा भएको थियो। उनको जन्म, बोधि प्राप्ति र महापरिनिर्वाण तीनै यही पूर्णिमामा सम्झिइन्छ।',
      'मानिसहरू स्वयम्भू, बौद्ध, लुम्बिनी जस्ता स्तूप र गुम्बा जान्छन्, बत्ती बाल्छन्, दान दिन्छन् र प्रवचन सुन्छन्। धेरैले यो दिन शान्त र शाकाहारी रूपमा बिताउँछन्।',
    ],
    [f('observed', 'Baisakh Purnima', 'वैशाख पूर्णिमा'), f('also', 'Swanya Punhi (Newar)', 'स्वांया पुन्ही (नेवार)')],
  ),

  'Janai Purnima': x(
    t('The Shrawan full moon, when the sacred thread is changed and protective threads are tied.', 'जनै फेरिने र रक्षाबन्धन बाँधिने श्रावण पूर्णिमा।'),
    [
      'Hindu men who wear the janai, the sacred thread, put on a new one after a ritual bath and prayers. Priests also tie a yellow or coloured protective thread, the doro, on the wrist of anyone who comes.',
      'In many homes, especially in the Terai, sisters tie a rakhi on their brothers. Newar families call the day Gunhu Punhi and eat kwati, a hearty soup of nine kinds of sprouted beans.',
      'Pilgrims gather at Gosainkunda and at Kumbheshwar in Patan for holy baths.',
    ],
    [
      'जनै लगाउने हिन्दू पुरुषहरू स्नान र पूजापछि नयाँ जनै लगाउँछन्। पुरोहितहरूले आउने सबैको नाडीमा रक्षाको डोरो पनि बाँधिदिन्छन्।',
      'धेरै घरमा, विशेषगरी तराईमा, दिदीबहिनीले दाजुभाइलाई राखी बाँध्छन्। नेवार समुदाय यसलाई गुन्हु पुन्ही भन्छ र नौ थरी टुसा उमारेको गेडागुडीको क्वाँटी खान्छ।',
      'गोसाइँकुण्ड र पाटनको कुम्भेश्वरमा तीर्थयात्रीहरू स्नान गर्न भेला हुन्छन्।',
    ],
    [f('observed', 'Shrawan Purnima', 'श्रावण पूर्णिमा'), f('food', 'Kwati (sprouted bean soup)', 'क्वाँटी'), f('also', 'Raksha Bandhan', 'रक्षाबन्धन')],
  ),

  'Gai Jatra': x(
    t('A Newar festival of cows, remembrance and humour, the day after Janai Purnima.', 'जनै पूर्णिमाको भोलिपल्ट मनाइने गाई, सम्झना र हाँसोको नेवार पर्व।'),
    [
      'Families who lost someone during the past year join a procession through the old towns of the Kathmandu Valley. A cow, or a child dressed as one, walks in memory of the person who died.',
      'Seeing how many families share the same loss is meant to bring comfort. The day also has a long tradition of satire, comedy and street performances, and Bhaktapur keeps an especially lively version.',
    ],
    [
      'बितेको वर्ष परिवारमा कसैको मृत्यु भएका घरहरू काठमाडौं उपत्यकाका पुराना बस्तीमा जुलुसमा सहभागी हुन्छन्। दिवंगतको सम्झनामा गाई, वा गाई बनाइएको बच्चा, घुमाइन्छ।',
      'आफूजस्तै शोकमा अरू पनि छन् भन्ने देख्दा मन हलुका होस् भन्ने यसको भाव हो। यो दिन व्यंग्य, हास्य र सडक प्रस्तुतिको पनि पुरानो परम्परा छ, र भक्तपुरको गाईजात्रा अझ रमाइलो हुन्छ।',
    ],
    [f('observed', 'Day after Janai Purnima', 'जनै पूर्णिमाको भोलिपल्ट'), f('who', 'Mainly Newar community', 'मुख्य गरी नेवार समुदाय'), f('also', 'Saa Paru', 'सापारु')],
  ),

  'Krishna Janmashtami': x(
    t('The birth of Lord Krishna, celebrated at midnight on the eighth day of the dark half.', 'कृष्णपक्षको अष्टमीको मध्यरातमा मनाइने भगवान् कृष्णको जन्मोत्सव।'),
    [
      'Krishna is believed to have been born at midnight, so many devotees fast through the day and break the fast after the midnight puja.',
      'Temples are decorated and filled with hymns. In Patan, the stone Krishna Mandir in Durbar Square draws long lines of devotees through the night.',
    ],
    [
      'कृष्णको जन्म मध्यरातमा भएको मानिन्छ, त्यसैले धेरै भक्तहरू दिनभर व्रत बसेर मध्यरातको पूजापछि व्रत तोड्छन्।',
      'मन्दिरहरू सजाइन्छन् र भजन कीर्तन चल्छ। पाटन दरबार क्षेत्रको कृष्ण मन्दिरमा रातभर भक्तहरूको लाम लाग्छ।',
    ],
    [f('observed', 'Bhadra Krishna Ashtami', 'भाद्र कृष्ण अष्टमी'), f('who', 'Hindus', 'हिन्दू')],
  ),

  'Kushe Aunsi (Father’s Day)': x(
    t('Nepali Father’s Day: children honour their fathers on the new moon of Bhadra.', 'सन्तानले बुबाको मुख हेरी सम्मान गर्ने भाद्र औंसी।'),
    [
      'Sons and daughters visit their fathers with sweets, fruit or a small gift and "look at father’s face", a custom called buwa ko mukh herne. Married daughters often come home for the day.',
      'Those whose father has died offer prayers or a shraddha in his memory. Gokarneshwar, northeast of Kathmandu, is a well known place for this.',
      'The name comes from kush, a sacred grass that priests gather on this day for rituals through the year.',
    ],
    [
      'छोराछोरीहरू मिठाइ, फलफूल वा सानो उपहार लिएर बुबाको मुख हेर्न जान्छन्। विवाहित छोरीहरू प्रायः यस दिन माइत आउँछन्।',
      'बुबा बितिसकेकाहरू उहाँको सम्झनामा पूजा वा श्राद्ध गर्छन्। काठमाडौंको उत्तरपूर्वमा रहेको गोकर्णेश्वर यसका लागि चिनिन्छ।',
      'वर्षभरिका पूजामा चाहिने पवित्र कुश यही दिन पुरोहितहरूले टिप्ने भएकाले यसलाई कुशे औंसी भनिन्छ।',
    ],
    [f('observed', 'Bhadra Aunsi', 'भाद्र औंसी'), f('also', 'Gokarna Aunsi', 'गोकर्ण औंसी')],
  ),

  'Hartalika Teej': x(
    t('A women’s festival of fasting, song and dance in honour of Parvati and Shiva.', 'पार्वती र शिवको सम्झनामा व्रत, गीत र नाचसहित मनाइने महिलाहरूको पर्व।'),
    [
      'Teej remembers Parvati’s devotion to Shiva. Women dress in red, gather to sing and dance, and many fast for the day, some without even water.',
      'Married women traditionally pray for their husband’s long life and unmarried women for a good partner, though many now also see it as a celebration of women together.',
      'The night before is dar, a feast with family and friends. Crowds of women visit Pashupatinath and other Shiva temples on the day.',
    ],
    [
      'तीजमा पार्वतीको शिवप्रतिको भक्ति सम्झिइन्छ। महिलाहरू रातो पहिरनमा भेला भएर नाचगान गर्छन्, र धेरैजसो व्रत बस्छन्, कोही त निराहार नै।',
      'परम्परागत रूपमा विवाहितहरू श्रीमान्‌को दीर्घायु र अविवाहितहरू असल जीवनसाथीको कामना गर्छन्। अहिले धेरैले यसलाई महिलाहरूको साझा उत्सवका रूपमा पनि लिन्छन्।',
      'अघिल्लो रात परिवार र साथीसँग दर खाइन्छ। तीजको दिन पशुपतिनाथ लगायत शिवालयमा महिलाहरूको घुइँचो लाग्छ।',
    ],
    [f('observed', 'Bhadra Shukla Tritiya', 'भाद्र शुक्ल तृतीया'), f('who', 'Mainly Hindu women', 'मुख्य गरी हिन्दू महिला'), f('food', 'Dar, the feast the night before', 'अघिल्लो रातको दर')],
  ),

  'Rishi Panchami': x(
    t('Two days after Teej, women honour the seven sages with a ritual bath and prayers.', 'तीजको दुई दिनपछि महिलाहरूले स्नान र पूजा गरी सप्तर्षिलाई सम्झने दिन।'),
    [
      'Rishi Panchami closes the Teej days. Women take a purifying bath, often in a river, and worship the Saptarishi, the seven sages of Hindu tradition.',
      'The bath and fast are traditionally meant to cleanse any breach of purity rules during the year. Many women today keep the rituals mainly as family tradition.',
    ],
    [
      'ऋषि पञ्चमीसँगै तीजका दिनहरू सकिन्छन्। महिलाहरू प्रायः नदीमा स्नान गरेर सप्तर्षिको पूजा गर्छन्।',
      'परम्परा अनुसार यो स्नान र व्रतले वर्षभरिमा भएका अशुद्धि मेटिन्छ भन्ने मान्यता छ। आज धेरैले यसलाई पारिवारिक चलनका रूपमा मनाउँछन्।',
    ],
    [f('observed', 'Bhadra Shukla Panchami', 'भाद्र शुक्ल पञ्चमी'), f('who', 'Mainly Hindu women', 'मुख्य गरी हिन्दू महिला')],
  ),

  'Indra Jatra': x(
    t('A Kathmandu festival for Indra, god of rain, with masked dances and the Kumari’s chariot.', 'वर्षाका देवता इन्द्रको सम्झनामा काठमाडौंमा हुने जात्रा, कुमारीको रथसहित।'),
    [
      'Indra Jatra runs over several days in old Kathmandu. A tall wooden pole, the yosin, is raised at Basantapur, and masked dancers such as Lakhe and Pulu Kisi perform in the streets.',
      'The living goddess Kumari rides through the city in her chariot, together with Ganesh and Bhairav. Faces of Akash Bhairav are shown and offered prayers.',
      'It is a Newar festival that also gives thanks for the monsoon harvest.',
    ],
    [
      'इन्द्रजात्रा पुरानो काठमाडौंमा केही दिनसम्म चल्छ। बसन्तपुरमा अग्लो काठको लिंगो (योसिं) ठड्याइन्छ, र लाखे, पुलुकिसी जस्ता मुकुण्डो नाच सडकमा देखाइन्छन्।',
      'जीवित देवी कुमारी गणेश र भैरवसँगै रथमा सहर घुम्छिन्। आकाश भैरवको मुखको दर्शन र पूजा गरिन्छ।',
      'यो वर्षायामको अन्न बालीप्रति आभार जनाउने नेवार पर्व पनि हो।',
    ],
    [f('who', 'Newar community, Kathmandu', 'नेवार समुदाय, काठमाडौं'), f('also', 'Yenya Punhi', 'येँयाः पुन्ही')],
  ),

  'Ghatasthapana': x(
    t('The first day of Dashain, when the sacred jar is set up and jamara seeds are sown.', 'घटस्थापना गरी जमरा राखिने दशैंको पहिलो दिन।'),
    [
      'Ghatasthapana means "placing the jar". A kalash filled with holy water is set up in the puja room as a seat for the goddess Durga.',
      'Barley or maize seeds are sown in sand and kept out of sunlight. Over ten days they grow into pale yellow shoots called jamara, given with tika on Vijaya Dashami.',
      'Daily prayers to Durga follow for the next nine nights, known as Navaratri.',
    ],
    [
      'घटस्थापनाको अर्थ घट (कलश) स्थापना गर्नु हो। दुर्गा भवानीको आसनका रूपमा पवित्र जल भरिएको कलश पूजाकोठामा स्थापना गरिन्छ।',
      'बालुवामा जौ वा मकै छरेर घाम नपर्ने ठाउँमा राखिन्छ। दस दिनमा त्यो पहेंलो जमरा बन्छ, जुन विजया दशमीमा टीकासँग लगाइन्छ।',
      'त्यसपछिका नौ रात, नवरात्र, दैनिक दुर्गाको पूजा गरिन्छ।',
    ],
    [f('observed', 'Ashwin Shukla Pratipada', 'आश्विन शुक्ल प्रतिपदा'), DASHAIN],
  ),

  'Fulpati': x(
    t('The seventh day of Dashain, when sacred flowers and leaves are brought to Kathmandu.', 'पवित्र फूल र पात काठमाडौं भित्र्याइने दशैंको सातौं दिन।'),
    [
      'Fulpati means "flowers and leaves". A bundle of sacred plants is carried from Gorkha to Hanuman Dhoka in Kathmandu, a custom from the days of the Shah kings.',
      'Families also bring fulpati into their own homes. For many people working away from home, this is the day the Dashain trip home begins in earnest.',
    ],
    [
      'फूलपाती भनेको फूल र पात हो। गोरखाबाट पवित्र फूलपाती काठमाडौंको हनुमानढोकामा भित्र्याइन्छ, जुन शाह राजाहरूको पालादेखिको चलन हो।',
      'घर घरमा पनि फूलपाती भित्र्याइन्छ। टाढा काम गर्ने धेरैका लागि दशैं मनाउन घर फर्कने चहलपहल यही बेला बढ्छ।',
    ],
    [f('observed', 'Ashwin Shukla Saptami', 'आश्विन शुक्ल सप्तमी'), DASHAIN],
  ),

  'Maha Ashtami': x(
    t('The eighth day of Dashain, devoted to the fierce forms of the goddess Durga.', 'दुर्गाका उग्र रूपको पूजा गरिने दशैंको आठौं दिन।'),
    [
      'On Maha Ashtami, devotees worship Durga in her fierce forms such as Kali. Temples are busy from early morning, and the night is known as Kal Ratri.',
      'Many temples and households offer animal sacrifices, and the meat becomes a family feast. Many other families offer fruit, pumpkins or coconuts instead, as their tradition holds.',
    ],
    [
      'महाअष्टमीमा कालीलगायत दुर्गाका उग्र रूपको पूजा हुन्छ। बिहानैदेखि मन्दिरमा भीड लाग्छ, र यो रातलाई कालरात्रि भनिन्छ।',
      'धेरै मन्दिर र घरमा पशुबलि दिइन्छ र त्यो मासु परिवारको भोजमा बाँडिन्छ। आफ्नो चलन अनुसार धेरै परिवारले बलिको सट्टा फलफूल, फर्सी वा नरिवल चढाउँछन्।',
    ],
    [f('observed', 'Ashwin Shukla Ashtami', 'आश्विन शुक्ल अष्टमी'), DASHAIN],
  ),

  'Maha Navami': x(
    t('The ninth day of Dashain, when people worship tools, vehicles and the goddess.', 'औजार, सवारी र देवीको पूजा गरिने दशैंको नवौं दिन।'),
    [
      'Navami is the last day of Navaratri. People honour the tools of their work, from vehicles and machines to pens and kitchen knives, asking for safety and success through the year.',
      'Durga is worshipped once more, and the Taleju temple in Kathmandu’s Durbar Square opens to the public on this one day of the year.',
    ],
    [
      'नवमी नवरात्रको अन्तिम दिन हो। सवारी साधन, मेसिनदेखि कलम र चक्कुसम्म आफ्नो कामका औजारको पूजा गरी वर्षभरि सुरक्षा र सफलताको कामना गरिन्छ।',
      'दुर्गाको फेरि पूजा हुन्छ, र काठमाडौं दरबार क्षेत्रको तलेजु मन्दिर वर्षमा एक पटक यही दिन सबैका लागि खुल्छ।',
    ],
    [f('observed', 'Ashwin Shukla Navami', 'आश्विन शुक्ल नवमी'), DASHAIN],
  ),

  'Vijaya Dashami': x(
    t('The main day of Dashain: tika, jamara and blessings from elders.', 'दशैंको मुख्य दिन: ठूलाबडाबाट टीका, जमरा र आशीर्वाद।'),
    [
      'Dashami celebrates the victory of good over evil, told as Durga’s win over the demon Mahishasura and, by many, Ram’s win over Ravan.',
      'Families gather and elders put tika, a mix of rice, yogurt and vermilion, on younger relatives’ foreheads, with jamara behind the ear and a blessing. Some families use white tika instead.',
      'Visits to relatives for tika go on for several days, up to Kojagrat Purnima. Meat dishes, sel roti and new clothes are part of the season for many.',
    ],
    [
      'दशमीमा असत्यमाथि सत्यको जित मनाइन्छ, दुर्गाले महिषासुरलाई र धेरैको मान्यतामा रामले रावणलाई जितेको कथासँग जोडेर।',
      'परिवार भेला हुन्छ र ठूलाबडाले साना सदस्यको निधारमा अक्षता, दही र सिन्दूर मिसाएको टीका लगाइदिन्छन्, कानमा जमरा सिउरिदिन्छन् र आशीर्वाद दिन्छन्। कतिपय परिवार सेतो टीका लगाउँछन्।',
      'आफन्तकहाँ टीका थाप्न जाने क्रम कोजाग्रत पूर्णिमासम्म चल्छ। धेरैका लागि मासु, सेलरोटी र नयाँ लुगा यो चाडका हिस्सा हुन्।',
    ],
    [f('observed', 'Ashwin Shukla Dashami', 'आश्विन शुक्ल दशमी'), DASHAIN],
  ),

  'Dashain Ekadashi': x(
    t('Papankusha Ekadashi, the day after Vijaya Dashami, with fasting and more tika visits.', 'विजया दशमीको भोलिपल्ट पर्ने पापाङ्कुशा एकादशी, व्रत र टीकाको दिन।'),
    [
      'This Ekadashi of the bright half of Ashwin is called Papankusha Ekadashi. Devout Hindus fast in honour of Vishnu, as on every Ekadashi.',
      'It falls in the middle of the tika days, so many families are still visiting relatives and receiving blessings.',
    ],
    [
      'आश्विन शुक्ल पक्षको यो एकादशीलाई पापाङ्कुशा एकादशी भनिन्छ। अरू एकादशी जस्तै धार्मिक हिन्दूहरू विष्णुको नाममा व्रत बस्छन्।',
      'यो टीकाका दिनहरूको बीचमा पर्ने भएकाले धेरै परिवार अझै आफन्तकहाँ टीका थाप्न गइरहेका हुन्छन्।',
    ],
    [f('observed', 'Ashwin Shukla Ekadashi', 'आश्विन शुक्ल एकादशी'), DASHAIN],
  ),

  'Kojagrat Purnima': x(
    t('The full moon that closes Dashain, a night to worship Laxmi and stay awake.', 'दशैं सकिने पूर्णिमा, लक्ष्मी पूजा गरी रात जाग्ने दिन।'),
    [
      'Kojagrat comes from "ko jagarti", who is awake? Tradition says the goddess Laxmi visits homes on this night and blesses those who are awake.',
      'Families worship Laxmi in the evening and many stay up late together. It is also the last day to receive Dashain tika.',
    ],
    [
      'कोजाग्रत शब्द "को जागर्ति", अर्थात् को जागा छ, बाट आएको हो। यो रात लक्ष्मी घर घरमा आएर जाग्राम बस्नेलाई आशीर्वाद दिन्छिन् भन्ने मान्यता छ।',
      'साँझ लक्ष्मी पूजा गरिन्छ र धेरै परिवार राति अबेरसम्म सँगै जाग्राम बस्छन्। दशैंको टीका थाप्ने अन्तिम दिन पनि यही हो।',
    ],
    [f('observed', 'Ashwin Purnima', 'आश्विन पूर्णिमा'), DASHAIN],
  ),

  'Kag Tihar': x(
    t('The first day of Tihar, when crows are fed as messengers.', 'काग पूजा गरी खुवाइने तिहारको पहिलो दिन।'),
    [
      'Tihar begins with the crow, long seen as a messenger, and in many tellings a messenger of Yama, god of death. Families leave rice and sweets on rooftops or in the yard for crows.',
      'Feeding them is said to keep bad news away. The five days of Tihar honour animals, the goddess Laxmi and the bond between brothers and sisters.',
    ],
    [
      'तिहार कागबाट सुरु हुन्छ। कागलाई सन्देशवाहक, धेरै कथामा यमराजको दूत, मानिन्छ। परिवारहरू छत वा आँगनमा भात र मिठाइ राखिदिन्छन्।',
      'कागलाई खुवाउँदा नराम्रो खबर टाढा रहन्छ भन्ने विश्वास छ। तिहारका पाँच दिनमा पशुपन्छी, लक्ष्मी र दाजुभाइ दिदीबहिनीको सम्बन्धलाई सम्मान गरिन्छ।',
    ],
    [TIHAR, f('observed', 'Two days before Laxmi Puja', 'लक्ष्मी पूजाको दुई दिन अघि')],
  ),

  'Kukur Tihar': x(
    t('The second day of Tihar, when dogs get garlands, tika and treats.', 'कुकुरलाई माला, टीका र मिठो खाना दिइने तिहारको दोस्रो दिन।'),
    [
      'Dogs are honoured as loyal friends and guardians, and in tradition as companions of Yama and of Bhairav. Every dog, pet or street dog, may get a marigold garland and a red tika.',
      'People offer meat, eggs or other treats. Police and army dogs are honoured in public ceremonies too.',
    ],
    [
      'कुकुरलाई वफादार साथी र रखवाला, अनि परम्परामा यमराज र भैरवको साथीका रूपमा सम्मान गरिन्छ। घरपालुवा होस् वा सडकको, कुकुरलाई सयपत्रीको माला र रातो टीका लगाइन्छ।',
      'मासु, अण्डा वा अरू मिठो खाना खुवाइन्छ। प्रहरी र सेनाका कुकुरलाई पनि समारोह गरी सम्मान गरिन्छ।',
    ],
    [TIHAR, f('observed', 'The day before Laxmi Puja', 'लक्ष्मी पूजाको अघिल्लो दिन')],
  ),

  'Laxmi Puja': x(
    t('The new moon of Tihar: cow worship by day, Laxmi and oil lamps by night.', 'तिहारको औंसी: दिनमा गाई पूजा, रातमा लक्ष्मी पूजा र बत्ती।'),
    [
      'In the morning, families worship the cow, a symbol of Laxmi. In the evening, homes are cleaned, painted with a path of red mud and colours from the door to the puja room, and lit with oil lamps and candles.',
      'Laxmi, goddess of wealth and good fortune, is worshipped at the evening puja. Groups of girls and women go house to house singing bhailo, and from the next day boys sing deusi.',
      'Shops and businesses often start new account books.',
    ],
    [
      'बिहान लक्ष्मीको प्रतीक मानिने गाईको पूजा गरिन्छ। साँझ घर सफा गरी ढोकादेखि पूजाकोठासम्म रातो माटो र रंगले बाटो कोरिन्छ, अनि दियो र मैनबत्ती बालिन्छ।',
      'साँझको पूजामा धनधान्यकी देवी लक्ष्मीको पूजा हुन्छ। केटी र महिलाहरूको समूह घर घरमा भैलो खेल्छ, र भोलिपल्टदेखि केटाहरू देउसी खेल्छन्।',
      'धेरै पसल र व्यापारीहरू नयाँ खाता यही बेला सुरु गर्छन्।',
    ],
    [TIHAR, f('observed', 'Kartik Aunsi', 'कार्तिक औंसी')],
  ),

  'Govardhan Puja': x(
    t('The fourth day of Tihar: oxen are worshipped, and Newars celebrate Mha Puja and New Year.', 'तिहारको चौथो दिन: गोरु पूजा, गोवर्धन पूजा र नेवारहरूको म्हपूजा तथा नयाँ वर्ष।'),
    [
      'The day remembers Krishna lifting Govardhan hill to shelter people from Indra’s storms. Many families worship oxen, and some make a small hill of cow dung to honour Govardhan.',
      'Newar families hold Mha Puja, a worship of one’s own body and soul, sitting before a colourful mandala. The day is also the New Year of Nepal Sambat.',
    ],
    [
      'कृष्णले इन्द्रको वर्षाबाट जोगाउन गोवर्धन पर्वत उचालेको कथा यस दिन सम्झिइन्छ। धेरै परिवार गोरुको पूजा गर्छन्, कतिपयले गोबरको सानो डाँडो बनाएर गोवर्धन पूजा गर्छन्।',
      'नेवार परिवारहरू रंगीन मण्डलअगाडि बसेर आफ्नै शरीर र आत्माको पूजा, म्हपूजा, गर्छन्। यही दिन नेपाल संवत्‌को नयाँ वर्ष पनि हो।',
    ],
    [TIHAR, f('observed', 'Kartik Shukla Pratipada', 'कार्तिक शुक्ल प्रतिपदा'), f('also', 'Goru Puja, Mha Puja', 'गोरु पूजा, म्हपूजा')],
  ),

  'Bhai Tika': x(
    t('The last day of Tihar, when sisters give brothers a seven-coloured tika.', 'तिहारको अन्तिम दिन, दिदीबहिनीले दाजुभाइलाई सप्तरंगी टीका लगाइदिने।'),
    [
      'Sisters pray to Yama for their brothers’ long life. They put a seven-coloured tika on the brother’s forehead and a garland of makhamali flowers, which keep their colour for a long time.',
      'Brothers give gifts or money in return, and sisters give back tika too. Plates of sweets, nuts and fruit are shared, and families travel far to be together.',
    ],
    [
      'दिदीबहिनीहरूले दाजुभाइको दीर्घायुका लागि यमराजसँग प्रार्थना गर्छन्। निधारमा सप्तरंगी टीका र लामो समय नओइलाउने मखमलीको माला लगाइदिन्छन्।',
      'दाजुभाइहरू बदलामा उपहार वा दक्षिणा दिन्छन् र दिदीबहिनीलाई पनि टीका लगाइदिन्छन्। मिठाइ, मसला र फलफूलको सगुन बाँडिन्छ, र यसका लागि टाढाटाढाबाट परिवार भेला हुन्छ।',
    ],
    [TIHAR, f('observed', 'Kartik Shukla Dwitiya', 'कार्तिक शुक्ल द्वितीया'), f('also', 'Kija Puja (Newar)', 'किजा पूजा (नेवार)')],
  ),

  'Chhath Parva': x(
    t('A festival of the Sun god, with fasting and offerings at rivers at sunset and sunrise.', 'सूर्य देवताको पर्व, व्रत र नदी किनारमा अस्ताउँदो र उदाउँदो सूर्यलाई अर्घ्य।'),
    [
      'Chhath honours the Sun and Chhathi Maiya over about four days. It is a major festival of the Maithili, Bhojpuri and Tharu communities and others in the Terai, and is now widely seen in Kathmandu too.',
      'Devotees, most often women, keep a strict fast, often without water. They stand in rivers and ponds to offer arghya to the setting sun, then return before dawn for the rising sun.',
      'Offerings include thekua, a sweet fried wheat cookie, along with fruit and sugarcane carried in bamboo baskets.',
    ],
    [
      'छठमा करिब चार दिनसम्म सूर्य र छठी मैयाको पूजा हुन्छ। यो तराईका मैथिली, भोजपुरी, थारू लगायत समुदायको ठूलो पर्व हो, र अहिले काठमाडौंमा पनि धेरै मनाइन्छ।',
      'व्रतालु, प्रायः महिला, कडा व्रत बस्छन्, धेरैजसो पानीसमेत नपिई। नदी वा पोखरीमा उभिएर अस्ताउँदो सूर्यलाई अर्घ्य दिन्छन्, र भोलिपल्ट बिहान उदाउँदो सूर्यलाई।',
      'प्रसादमा ठेकुवा, फलफूल र उखु हुन्छ, जुन बाँसको डालोमा लगिन्छ।',
    ],
    [f('observed', 'Kartik Shukla Shashthi', 'कार्तिक शुक्ल षष्ठी'), f('who', 'Mainly Terai communities', 'मुख्य गरी तराईका समुदाय'), f('food', 'Thekua', 'ठेकुवा')],
  ),

  'Yomari Punhi': x(
    t('A Newar harvest festival on the Mangsir full moon, famous for yomari dumplings.', 'मंसिर पूर्णिमामा मनाइने नेवार समुदायको अन्न भित्र्याउने पर्व, योमरीका लागि प्रसिद्ध।'),
    [
      'Yomari Punhi marks the end of the rice harvest. Families make yomari, steamed rice-flour dumplings with a pointed tip, filled with chaku (molasses) or sesame.',
      'Yomari are offered to the gods, especially Annapurna, goddess of grain, and then shared with family. In some places children go door to door singing and receive yomari.',
    ],
    [
      'योमरी पुन्हीले धान भित्र्याउने काम सकिएको जनाउँछ। परिवारहरू चाकु वा तिल भरेर चुच्चो परेको, बाफमा पकाइएको चामलको पीठोको योमरी बनाउँछन्।',
      'योमरी अन्नकी देवी अन्नपूर्णा लगायत देवदेवीलाई चढाएर परिवारसँग बाँडेर खाइन्छ। कतिपय ठाउँमा केटाकेटीहरू घर घर गीत गाउँदै योमरी माग्छन्।',
    ],
    [f('observed', 'Mangsir (Thinla) Purnima', 'मंसिर (थिंला) पूर्णिमा'), f('who', 'Newar community', 'नेवार समुदाय'), f('food', 'Yomari with chaku or sesame', 'चाकु वा तिलको योमरी')],
  ),

  'Basanta Panchami': x(
    t('The start of spring and the day to worship Saraswati, goddess of learning.', 'वसन्त ऋतुको आगमन र विद्याकी देवी सरस्वतीको पूजा गरिने दिन।'),
    [
      'Students and teachers worship Saraswati, often placing books, pens and instruments before her. Schools hold small pujas, and temples of Saraswati are crowded.',
      'Many families choose this day for a child’s first lesson in writing letters. It is also counted a good day for weddings and new beginnings.',
    ],
    [
      'विद्यार्थी र शिक्षकहरू सरस्वतीको पूजा गर्छन्, प्रायः किताब, कलम र बाजा अगाडि राखेर। विद्यालयमा सानो पूजा हुन्छ र सरस्वती मन्दिरमा भीड लाग्छ।',
      'धेरै परिवार बालबालिकालाई अक्षर चिनाउन, अक्षरारम्भ गर्न, यही दिन रोज्छन्। विवाह र नयाँ काम थाल्न पनि यो दिन शुभ मानिन्छ।',
    ],
    [f('observed', 'Magh Shukla Panchami', 'माघ शुक्ल पञ्चमी'), f('also', 'Saraswati Puja, Shree Panchami', 'सरस्वती पूजा, श्री पञ्चमी')],
  ),

  'Maha Shivaratri': x(
    t('The great night of Shiva, with fasting, vigils and crowds at Pashupatinath.', 'शिवको महान् रात, व्रत, जाग्राम र पशुपतिनाथमा भीड।'),
    [
      'Devotees fast and stay awake through the night worshipping Shiva. Pashupatinath fills with pilgrims, including many sadhus who travel from across Nepal and India.',
      'Small bonfires are lit at homes and street corners to keep warm on the cold night. Nepal Army Day is also marked on this day.',
    ],
    [
      'भक्तहरू व्रत बसेर रातभर जाग्राम बसी शिवको पूजा गर्छन्। पशुपतिनाथमा नेपाल र भारतभरिबाट आएका साधुसहित तीर्थयात्रीको भीड लाग्छ।',
      'जाडो रातमा न्यानो हुन घर र चोकहरूमा सानो आगो बालिन्छ। यही दिन नेपाली सेना दिवस पनि मनाइन्छ।',
    ],
    [f('observed', 'Falgun Krishna Chaturdashi', 'फाल्गुन कृष्ण चतुर्दशी'), f('where', 'Pashupatinath and Shiva temples', 'पशुपतिनाथ र शिवालय')],
  ),

  'Holi (Hills)': x(
    t('The festival of colours on the Falgun full moon, played in the hills and Kathmandu.', 'फाल्गुन पूर्णिमामा पहाड र काठमाडौंमा खेलिने रंगको पर्व।'),
    [
      'People smear each other with coloured powder, throw water and celebrate the arrival of spring. The story of young Prahlad saved from the fire of Holika is told around this time.',
      'In Kathmandu a tall pole, the chir, is raised at Basantapur about a week before and burned at the end. The Terai plays Holi on the following day.',
    ],
    [
      'मानिसहरू एकअर्कालाई अबिर दल्छन्, पानी छ्याप्छन् र वसन्तको स्वागत गर्छन्। होलिकाको आगोबाट बालक प्रह्लाद बचेको कथा यो बेला सम्झिइन्छ।',
      'काठमाडौंको बसन्तपुरमा करिब एक हप्ता अघि चीर ठड्याइन्छ र अन्त्यमा जलाइन्छ। तराईमा होली भोलिपल्ट खेलिन्छ।',
    ],
    [f('observed', 'Falgun Purnima', 'फाल्गुन पूर्णिमा'), f('also', 'Fagu Purnima', 'फागु पूर्णिमा')],
  ),

  'Holi (Terai)': x(
    t('The Terai’s Holi, a day after the hills, played with colours, songs and sweets.', 'पहाडको भोलिपल्ट तराईमा रंग, गीत र मिठाइसँग खेलिने होली।'),
    [
      'In the Terai, Holi follows the custom of neighbouring north India and is played the day after the hills. The night before, a bonfire, Holika Dahan, is lit.',
      'Friends and neighbours play with colours and water, sing fagua songs and visit homes for sweets such as gujiya and malpua.',
    ],
    [
      'तराईमा होली छिमेकी उत्तर भारतको चलनसँग मिल्दो गरी पहाडको भोलिपल्ट खेलिन्छ। अघिल्लो रात होलिका दहनको आगो बालिन्छ।',
      'साथी र छिमेकीहरू रंग र पानी खेल्छन्, फगुवा गीत गाउँछन् र गुझिया, मालपुवा जस्ता मिठाइ खान घर घर पुग्छन्।',
    ],
    [f('observed', 'Day after Falgun Purnima', 'फाल्गुन पूर्णिमाको भोलिपल्ट'), f('who', 'Terai communities', 'तराईका समुदाय')],
  ),

  'Ghode Jatra': x(
    t('The horse festival at Tundikhel in Kathmandu, on the new moon of Chaitra.', 'चैत्र औंसीमा काठमाडौंको टुँडिखेलमा हुने घोडाको जात्रा।'),
    [
      'The Nepal Army holds horse races and displays on the Tundikhel ground. A local legend says the sound of galloping hooves keeps a demon buried under the field from rising.',
      'In the old city, Newar families celebrate Pahan Charhe around the same days, with goddesses carried through the streets and family feasts. The holiday is mainly for the Kathmandu Valley.',
    ],
    [
      'नेपाली सेनाले टुँडिखेलमा घोडा दौड र प्रदर्शन गर्छ। मैदानमुनि गाडिएको राक्षस घोडाको टापको आवाजले उठ्न सक्दैन भन्ने लोककथा छ।',
      'पुरानो सहरमा नेवार परिवारहरू यही बेला पाहाँ चह्रे मनाउँछन्, देवीहरूलाई खटमा घुमाइन्छ र भोज हुन्छ। बिदा मुख्य गरी काठमाडौं उपत्यकामा हुन्छ।',
    ],
    [f('observed', 'Chaitra Aunsi', 'चैत्र औंसी'), f('where', 'Tundikhel, Kathmandu', 'टुँडिखेल, काठमाडौं')],
  ),

  'Nepali New Year': x(
    t('Baisakh 1, the first day of the Bikram Sambat year.', 'वैशाख १, विक्रम संवत्‌को नयाँ वर्षको पहिलो दिन।'),
    [
      'The Bikram Sambat year begins in mid April, when the sun enters Aries in the sidereal zodiac. People visit temples, meet family and go on outings.',
      'In Bhaktapur, the New Year falls within Bisket Jatra, with chariots pulled through the streets and a tall pole raised and brought down.',
    ],
    [
      'सूर्य मेष राशिमा प्रवेश गर्दा, अप्रिलको मध्यतिर, विक्रम संवत्‌को नयाँ वर्ष सुरु हुन्छ। मानिसहरू मन्दिर जान्छन्, परिवारसँग भेट्छन् र घुम्न निस्कन्छन्।',
      'भक्तपुरमा नयाँ वर्ष बिस्केट जात्राभित्र पर्छ, जसमा रथ तानिन्छ र अग्लो लिंगो ठड्याएर ढालिन्छ।',
    ],
    [f('observed', 'Baisakh 1', 'वैशाख १'), f('also', 'Navavarsha', 'नववर्ष')],
  ),

  'Loktantra Diwas': x(
    t('Democracy Day of 2063 BS, when the people’s movement restored parliament.', '२०६३ सालको जनआन्दोलनपछि संसद् पुनर्स्थापना भएको सम्झनामा लोकतन्त्र दिवस।'),
    [
      'On Baisakh 11, 2063 BS (April 2006), after weeks of nationwide protests known as the second Jana Andolan, the king agreed to restore the dissolved parliament.',
      'The day is marked with official programmes honouring those who took part and those who lost their lives in the movement.',
    ],
    [
      '२०६३ वैशाख ११ मा दोस्रो जनआन्दोलनका रूपमा चिनिने हप्तौंको देशव्यापी आन्दोलनपछि राजाले विघटित संसद् पुनर्स्थापना गर्न स्वीकारे।',
      'यस दिन आन्दोलनमा सहभागी र सहिद भएकाहरूलाई सम्झँदै सरकारी कार्यक्रम हुन्छन्।',
    ],
    [f('observed', 'Baisakh 11', 'वैशाख ११'), f('marks', '2063 BS (2006 AD)', 'वि.सं. २०६३')],
  ),

  'Ganatantra Diwas': x(
    t('Republic Day: in 2065 BS Nepal became a federal democratic republic.', 'गणतन्त्र दिवस: २०६५ सालमा नेपाल संघीय लोकतान्त्रिक गणतन्त्र बनेको दिन।'),
    [
      'On Jestha 15, 2065 BS (May 2008), the first Constituent Assembly declared Nepal a federal democratic republic, ending the Shah monarchy.',
      'The day is a public holiday with official ceremonies and cultural programmes.',
    ],
    [
      '२०६५ जेठ १५ मा पहिलो संविधानसभाले नेपाललाई संघीय लोकतान्त्रिक गणतन्त्र घोषणा गर्‍यो र शाह वंशको राजतन्त्र अन्त्य भयो।',
      'यो दिन सार्वजनिक बिदा हुन्छ, र सरकारी समारोह तथा सांस्कृतिक कार्यक्रम हुन्छन्।',
    ],
    [f('observed', 'Jestha 15', 'जेठ १५'), f('marks', '2065 BS (2008 AD)', 'वि.सं. २०६५')],
  ),

  'Ropain Diwas': x(
    t('Asar 15, National Paddy Day: rice planting, mud, songs and dahi chiura.', 'असार १५, राष्ट्रिय धान दिवस: रोपाइँ, हिलो, गीत र दही चिउरा।'),
    [
      'Mid Asar is the heart of the rice planting season. Farmers plant seedlings in flooded fields while singing asare songs, and friends join in the fun of playing in the mud.',
      'The traditional food is dahi chiura, beaten rice with yogurt. The day is also National Paddy Day, honouring farmers and rice farming.',
    ],
    [
      'असारको मध्य धान रोप्ने मुख्य समय हो। किसानहरू असारे गीत गाउँदै हिलो खेतमा बीउ रोप्छन्, र साथीहरू हिलो खेल्न रमाउँछन्।',
      'यो दिन दही चिउरा खाने चलन छ। किसान र धान खेतीलाई सम्मान गर्दै यसलाई राष्ट्रिय धान दिवसका रूपमा पनि मनाइन्छ।',
    ],
    [f('observed', 'Asar 15', 'असार १५'), f('food', 'Dahi chiura', 'दही चिउरा'), f('also', 'Asar Pandhra', 'असार पन्ध्र')],
  ),

  'Sambidhan Diwas': x(
    t('Constitution Day: Nepal’s current constitution was issued on Asoj 3, 2072 BS.', 'संविधान दिवस: नेपालको वर्तमान संविधान २०७२ असोज ३ मा जारी भएको दिन।'),
    [
      'On Asoj 3, 2072 BS (September 2015), the second Constituent Assembly issued the Constitution of Nepal, which set up a federal system of seven provinces.',
      'The day is marked with official programmes, and many people light lamps in the evening.',
    ],
    [
      '२०७२ असोज ३ मा दोस्रो संविधानसभाले नेपालको संविधान जारी गर्‍यो, जसले सात प्रदेशसहितको संघीय व्यवस्था स्थापना गर्‍यो।',
      'यस दिन सरकारी कार्यक्रम हुन्छन्, र धेरैले साँझ दियो बाल्छन्।',
    ],
    [f('observed', 'Asoj 3', 'असोज ३'), f('marks', '2072 BS (2015 AD)', 'वि.सं. २०७२')],
  ),

  'Tamu Lhosar': x(
    t('The Gurung (Tamu) New Year, celebrated on Poush 15.', 'पुस १५ मा मनाइने गुरुङ (तमु) समुदायको नयाँ वर्ष।'),
    [
      'Tamu Lhosar begins the new year for the Gurung people. Each year takes the name of one of twelve animals in a repeating cycle.',
      'People wear traditional dress and jewellery, gather for cultural programmes, songs and dances, and share feasts with family. Large gatherings take place in Pokhara and Kathmandu.',
    ],
    [
      'तमु ल्होसारबाट गुरुङ समुदायको नयाँ वर्ष सुरु हुन्छ। हरेक वर्षलाई बाह्र जनावरको चक्रमध्ये एउटाको नाम दिइन्छ।',
      'मानिसहरू परम्परागत पहिरन र गहना लगाएर सांस्कृतिक कार्यक्रम, गीत र नाचमा भेला हुन्छन्, र परिवारसँग भोज खान्छन्। पोखरा र काठमाडौंमा ठूलो जमघट हुन्छ।',
    ],
    [f('observed', 'Poush 15', 'पुस १५'), f('who', 'Gurung (Tamu) community', 'गुरुङ (तमु) समुदाय')],
  ),

  'Prithvi Jayanti': x(
    t('The birth anniversary of Prithvi Narayan Shah, who unified Nepal.', 'नेपाल एकीकरण गर्ने पृथ्वीनारायण शाहको जन्मजयन्ती।'),
    [
      'Prithvi Narayan Shah was the 18th century king of Gorkha who brought many small states together into what became modern Nepal.',
      'The day is also called National Unity Day. Programs are held at his statue in front of Singha Durbar and in Gorkha.',
    ],
    [
      'पृथ्वीनारायण शाह अठारौं शताब्दीका गोरखाका राजा थिए, जसले साना राज्यहरूलाई जोडेर आधुनिक नेपालको जग बसाए।',
      'यस दिनलाई राष्ट्रिय एकता दिवस पनि भनिन्छ। सिंहदरबार अगाडिको सालिक र गोरखामा कार्यक्रम हुन्छन्।',
    ],
    [f('observed', 'Poush 27', 'पुस २७'), f('also', 'National Unity Day', 'राष्ट्रिय एकता दिवस')],
  ),

  'Maghe Sankranti': x(
    t('Magh 1, when the sun turns north: ghee, chaku, sesame and yams.', 'माघ १, सूर्य उत्तरायण हुने दिन: घिउ, चाकु, तिल र तरुल।'),
    [
      'The sun enters Makar (Capricorn) and the days begin to grow longer. Families eat warming foods: ghee, chaku, sesame laddu, sweet potato and yam.',
      'Many take a holy dip at river confluences such as Devghat. For the Tharu community it is Maghi, their New Year, and the Magar community also celebrates it widely.',
    ],
    [
      'सूर्य मकर राशिमा प्रवेश गर्छ र दिन लामो हुन थाल्छ। परिवारहरू घिउ, चाकु, तिलको लड्डु, सखरखण्ड र तरुल जस्ता शरीर तताउने खानेकुरा खान्छन्।',
      'धेरैजना देवघाट जस्ता दोभानमा स्नान गर्छन्। थारू समुदायका लागि यो माघी, उनीहरूको नयाँ वर्ष हो, र मगर समुदायले पनि यसलाई धुमधामसँग मनाउँछ।',
    ],
    [f('observed', 'Magh 1', 'माघ १'), f('food', 'Ghee, chaku, til laddu, yam', 'घिउ, चाकु, तिलको लड्डु, तरुल'), f('also', 'Maghi (Tharu)', 'माघी (थारू)')],
  ),

  'Shahid Diwas': x(
    t('Martyrs’ Day, honouring those who gave their lives for Nepal’s freedom and democracy.', 'देश र लोकतन्त्रका लागि ज्यान दिनेहरूलाई सम्झने सहिद दिवस।'),
    [
      'The day remembers four martyrs executed under Rana rule in 1997 BS: Shukraraj Shastri, Dharmabhakta Mathema, Dashrath Chand and Gangalal Shrestha, along with all who died for the nation.',
      'Wreaths are laid at Shahid Gate in Kathmandu, and the days before it are observed as Martyrs’ Week.',
    ],
    [
      'यस दिन १९९७ सालमा राणा शासनले मृत्युदण्ड दिएका शुक्रराज शास्त्री, धर्मभक्त माथेमा, दशरथ चन्द र गंगालाल श्रेष्ठसहित देशका लागि बलिदान दिने सबैलाई सम्झिइन्छ।',
      'काठमाडौंको सहिदगेटमा माल्यार्पण गरिन्छ, र यसअघिका दिनलाई सहिद सप्ताहका रूपमा मनाइन्छ।',
    ],
    [f('observed', 'Magh 16', 'माघ १६')],
  ),

  'Prajatantra Diwas': x(
    t('Democracy Day: the end of Rana rule in 2007 BS.', 'प्रजातन्त्र दिवस: २००७ सालमा राणा शासन अन्त्य भएको दिन।'),
    [
      'On Falgun 7, 2007 BS (February 1951), King Tribhuvan announced the end of the 104-year Rana rule and the start of democracy in Nepal.',
      'The day is marked with official programmes and a public ceremony at Tundikhel.',
    ],
    [
      '२००७ फागुन ७ मा राजा त्रिभुवनले १०४ वर्षे राणा शासनको अन्त्य र नेपालमा प्रजातन्त्रको घोषणा गरे।',
      'यस दिन टुँडिखेलमा समारोहसहित सरकारी कार्यक्रम हुन्छन्।',
    ],
    [f('observed', 'Falgun 7', 'फागुन ७'), f('marks', '2007 BS (1951 AD)', 'वि.सं. २००७')],
  ),

  'New Year (AD)': x(
    t('January 1, the first day of the Gregorian year.', 'जनवरी १, अंग्रेजी (ग्रेगोरियन) वर्षको पहिलो दिन।'),
    [
      'Nepal’s official calendar is Bikram Sambat, but the Gregorian year is used widely for business, travel and school abroad.',
      'Many people, especially in cities, celebrate the night before with friends, music and fireworks.',
    ],
    [
      'नेपालको आधिकारिक पात्रो विक्रम संवत् हो, तर व्यापार, यात्रा र विदेशसँगको कामकाजमा अंग्रेजी वर्ष धेरै चल्छ।',
      'विशेषगरी सहरमा धेरैजना अघिल्लो रात साथीसँग संगीत र आतिशबाजीसहित नयाँ वर्ष मनाउँछन्।',
    ],
    [f('observed', 'January 1', 'जनवरी १')],
  ),

  'Women’s Day': x(
    t('International Women’s Day, March 8, for women’s rights and equality.', 'मार्च ८, महिला अधिकार र समानताका लागि अन्तर्राष्ट्रिय नारी दिवस।'),
    [
      'Women’s Day celebrates women’s achievements and calls for equal rights and opportunities.',
      'In Nepal it is marked with rallies, programmes and awards across the country.',
    ],
    [
      'नारी दिवसमा महिलाका उपलब्धि मनाइन्छ र समान अधिकार तथा अवसरको आवाज उठाइन्छ।',
      'नेपालमा देशभर र्‍याली, कार्यक्रम र सम्मानसहित यो दिन मनाइन्छ।',
    ],
    [f('observed', 'March 8', 'मार्च ८')],
  ),

  'Valentine’s Day': x(
    t('February 14, a day for love, friendship and partners.', 'फेब्रुअरी १४, प्रेम, मित्रता र जीवनसाथीका लागि मनाइने दिन।'),
    [
      'Valentine’s Day takes its name from Saint Valentine and became a day for couples in Europe and later around the world.',
      'In Nepal’s cities, young people especially exchange roses, cards and gifts, and cafes and restaurants fill up.',
    ],
    [
      'भ्यालेन्टाइन डे सन्त भ्यालेन्टाइनको नामबाट आएको हो, र युरोप हुँदै संसारभर प्रेमीप्रेमिकाको दिनका रूपमा फैलियो।',
      'नेपालका सहरमा विशेषगरी युवाहरू गुलाफ, कार्ड र उपहार साटासाट गर्छन्, र क्याफे तथा रेस्टुरेन्टमा भीड लाग्छ।',
    ],
    [f('observed', 'February 14', 'फेब्रुअरी १४')],
  ),

  'Earth Day': x(
    t('April 22, a worldwide day of action for the planet.', 'अप्रिल २२, पृथ्वी जोगाउन विश्वभर मनाइने दिन।'),
    [
      'Earth Day began in 1970 and is now marked in countries around the world to raise awareness about pollution, climate and nature.',
      'Schools and groups in Nepal hold clean-up drives, tree planting and talks.',
    ],
    [
      'पृथ्वी दिवस सन् १९७० मा सुरु भएको हो, र अहिले प्रदूषण, जलवायु र प्रकृतिबारे सचेतना जगाउन संसारभर मनाइन्छ।',
      'नेपालमा विद्यालय र संस्थाहरू सरसफाइ, वृक्षरोपण र अन्तरक्रिया कार्यक्रम गर्छन्।',
    ],
    [f('observed', 'April 22', 'अप्रिल २२')],
  ),

  'International Everest Day': x(
    t('May 29, remembering the first ascent of Everest (Sagarmatha) in 1953.', 'मे २९, सन् १९५३ मा सगरमाथाको पहिलो आरोहण भएको सम्झना।'),
    [
      'On May 29, 1953, Tenzing Norgay Sherpa and Edmund Hillary became the first people known to stand on the summit of Sagarmatha.',
      'Nepal marks the day with programmes honouring climbers and mountain communities, and with talks on keeping the Himalaya clean.',
    ],
    [
      'सन् १९५३ मे २९ मा तेन्जिङ नोर्गे शेर्पा र एडमन्ड हिलारी सगरमाथाको चुचुरोमा पुग्ने पहिलो ज्ञात मानिस बने।',
      'नेपालमा यो दिन आरोही र हिमाली समुदायलाई सम्मान गर्दै, र हिमाल सफा राख्ने सन्देशसहित कार्यक्रम गरिन्छ।',
    ],
    [f('observed', 'May 29', 'मे २९'), f('also', 'Sagarmatha Day', 'सगरमाथा दिवस')],
  ),

  'World Environment Day': x(
    t('June 5, the United Nations day for protecting the environment.', 'जुन ५, वातावरण संरक्षणका लागि संयुक्त राष्ट्रसंघले मनाउने दिन।'),
    [
      'Led by the United Nations, World Environment Day picks a theme each year, such as plastic pollution or land restoration.',
      'In Nepal it is marked with clean-up campaigns, tree planting and school programmes.',
    ],
    [
      'संयुक्त राष्ट्रसंघको अगुवाइमा मनाइने विश्व वातावरण दिवसको हरेक वर्ष प्लास्टिक प्रदूषण वा भूमि पुनर्स्थापना जस्तो एउटा नारा हुन्छ।',
      'नेपालमा सरसफाइ अभियान, वृक्षरोपण र विद्यालय कार्यक्रमसहित यो दिन मनाइन्छ।',
    ],
    [f('observed', 'June 5', 'जुन ५')],
  ),

  'International Yoga Day': x(
    t('June 21, the United Nations day celebrating yoga.', 'जुन २१, योगलाई सम्मान गर्न संयुक्त राष्ट्रसंघले तोकेको दिन।'),
    [
      'The United Nations declared June 21 International Yoga Day, and it has been held every year since 2015. The date is close to the longest day of the year.',
      'People in Nepal join group yoga sessions in parks, schools and community halls.',
    ],
    [
      'संयुक्त राष्ट्रसंघले जुन २१ लाई अन्तर्राष्ट्रिय योग दिवस घोषणा गरेपछि सन् २०१५ देखि हरेक वर्ष मनाइन्छ। यो मिति वर्षको सबैभन्दा लामो दिनको नजिक पर्छ।',
      'नेपालमा पार्क, विद्यालय र सामुदायिक भवनमा सामूहिक योग अभ्यास गरिन्छ।',
    ],
    [f('observed', 'June 21', 'जुन २१')],
  ),

  'International Mountain Day': x(
    t('December 11, the United Nations day for mountains and mountain people.', 'डिसेम्बर ११, हिमाल पहाड र त्यहाँका बासिन्दाका लागि संयुक्त राष्ट्रसंघको दिन।'),
    [
      'International Mountain Day draws attention to mountain environments and the people who live in them, from glaciers and water to livelihoods.',
      'For Nepal, home of eight of the world’s ten highest peaks, the day is marked with talks and programmes on the Himalaya.',
    ],
    [
      'अन्तर्राष्ट्रिय पर्वत दिवसले हिमनदी र पानीदेखि जीविकोपार्जनसम्म, हिमाली वातावरण र त्यहाँका मानिसप्रति ध्यान खिच्छ।',
      'विश्वका दस अग्ला मध्ये आठ हिमाल भएको नेपालमा यो दिन हिमालयबारे अन्तरक्रिया र कार्यक्रमसहित मनाइन्छ।',
    ],
    [f('observed', 'December 11', 'डिसेम्बर ११')],
  ),

  'Labour Day': x(
    t('May 1, International Workers’ Day.', 'मे १, अन्तर्राष्ट्रिय मजदुर दिवस।'),
    [
      'Labour Day honours workers and the struggle for fair wages and an eight-hour working day.',
      'Trade unions in Nepal hold rallies and programmes on workers’ rights.',
    ],
    [
      'मजदुर दिवसले श्रमिक र उचित ज्याला तथा आठ घण्टे कार्यदिनका लागि भएको संघर्षलाई सम्मान गर्छ।',
      'नेपालमा ट्रेड युनियनहरू श्रमिक अधिकारबारे र्‍याली र कार्यक्रम गर्छन्।',
    ],
    [f('observed', 'May 1', 'मे १'), f('also', 'May Day', 'मे दिवस')],
  ),

  'Christmas': x(
    t('December 25, the Christian festival of the birth of Jesus.', 'डिसेम्बर २५, येशूको जन्म मनाउने इसाई पर्व।'),
    [
      'Christians celebrate the birth of Jesus with church services, carols and time with family.',
      'Churches and some shops in Nepal are decorated with lights and Christmas trees, and many friends of other faiths join in too.',
    ],
    [
      'इसाईहरू चर्चमा प्रार्थना, क्यारोल गीत र परिवारसँग रमाइलो गरेर येशूको जन्म मनाउँछन्।',
      'नेपालमा चर्च र कतिपय पसल बत्ती र क्रिसमस ट्रीले सजिन्छन्, र अरू धर्मका साथीहरू पनि रमाइलोमा सामेल हुन्छन्।',
    ],
    [f('observed', 'December 25', 'डिसेम्बर २५'), f('who', 'Christians', 'इसाई समुदाय')],
  ),

  // Ekadashis, Pradosh and the rest of the dated calendar. The sheet adds each event's own date
  // and tithi, so these say what the day is, not which month it falls in.

  'Aja Ekadashi Vrata': ekadashi(),
  'Amalaki Ekadashi Vrata': ekadashi(),
  'Apara Ekadashi Vrata': ekadashi(),
  'Bhima Ekadashi Vrata': ekadashi(),
  'Indira Ekadashi Vrata': ekadashi(),
  'Kamada Ekadashi Vrata': ekadashi(),
  'Kamika Ekadashi Vrata': ekadashi(),
  'Mohini Ekadashi Vrata': ekadashi(),
  'Papamochani Ekadashi Vrata': ekadashi(),
  'Rama Ekadashi Vrata': ekadashi(),
  'Safala Ekadashi Vrata': ekadashi(),
  'Shattila Ekadashi Vrata': ekadashi(),
  'Utpattika Ekadashi Vrata': ekadashi(),
  'Varuthini Ekadashi Vrata': ekadashi(),
  'Vijaya Ekadashi Vrata': ekadashi(),
  'Yogini Ekadashi Vrata': ekadashi(),
  'Apara Ekadashi': ekadashi(),
  'Nirjala Ekadashi Vrata': ekadashi(
    'Nirjala means without water: those who keep it go the whole day without food or even water. It is counted the strictest Ekadashi of the year.',
    'निर्जला भनेको पानीबिना हो: यो व्रत बस्नेहरू दिनभर खाना मात्र होइन पानी पनि लिँदैनन्। यसलाई वर्षकै सबैभन्दा कडा एकादशी मानिन्छ।',
  ),
  'Harishayani Ekadashi Vrata': ekadashi(
    'On this Ekadashi Vishnu is said to lie down for four months of sleep, which begins Chaturmas. In Nepal many households plant tulsi on this day.',
    'यस एकादशीमा भगवान् विष्णु चार महिनाका लागि शयन गर्छन् भन्ने मान्यता छ, र यहीँबाट चातुर्मास सुरु हुन्छ। नेपालमा धेरै घरमा यो दिन तुलसी रोपिन्छ।',
  ),
  'Hariparivartini Ekadashi Vrata': ekadashi(
    'Vishnu, asleep since Harishayani Ekadashi, is said to turn onto his other side on this day.',
    'हरिशयनी एकादशीदेखि शयनमा रहेका विष्णुले यो दिन कोल्टे फेर्छन् भन्ने मान्यता छ।',
  ),
  'Haribodhini Ekadashi Vrata': ekadashi(
    'Vishnu is said to wake from his four months of sleep, which ends Chaturmas. Weddings and other auspicious work resume after it, and Budhanilkantha draws large crowds.',
    'विष्णु चार महिनाको शयनबाट ब्युँझन्छन् भन्ने मान्यता छ, र चातुर्मास सकिन्छ। यसपछि विवाह जस्ता शुभ काम फेरि सुरु हुन्छन्, र बुढानीलकण्ठमा ठूलो भीड लाग्छ।',
  ),
  'Padmini Ekadashi Vrata': ekadashi(
    'Padmini falls in the bright half of an adhik maas, the extra lunar month, so it comes only in years that have one.',
    'पद्मिनी एकादशी अधिक मासको शुक्ल पक्षमा पर्छ, त्यसैले अधिक मास भएका वर्षमा मात्र आउँछ।',
  ),
  'Parama Ekadashi Vrata': ekadashi(
    'Parama falls in the dark half of an adhik maas, the extra lunar month, so it comes only in years that have one.',
    'परमा एकादशी अधिक मासको कृष्ण पक्षमा पर्छ, त्यसैले अधिक मास भएका वर्षमा मात्र आउँछ।',
  ),
  'Putrada Ekadashi Vrata': ekadashi(
    'There are two Putrada Ekadashis a year. Parents keep the fast for the wellbeing of their children, and couples for the wish to have a child.',
    'वर्षमा दुई पटक पुत्रदा एकादशी पर्छ। आमाबुबा सन्तानको कल्याणका लागि र दम्पती सन्तान प्राप्तिको कामनाले यो व्रत बस्छन्।',
  ),
  'Mokshada Ekadashi Vrata': ekadashi(
    'Mokshada Ekadashi falls on the same day as Gita Jayanti, when the Bhagavad Gita is remembered.',
    'मोक्षदा एकादशी र गीता जयन्ती एकै दिन पर्छन्, जुन दिन भगवद्गीता सम्झिइन्छ।',
  ),

  'Pradosh Vrata': pradosh(),
  'Som Pradosh Vrata': pradosh(
    'When Pradosh falls on a Monday, Shiva’s own day, it is called Som Pradosh and is held especially auspicious.',
    'प्रदोष सोमबार, अर्थात् शिवकै दिनमा पर्दा यसलाई सोम प्रदोष भनिन्छ र विशेष शुभ मानिन्छ।',
  ),

  'Udhauli Parva': x(
    t('The Kirat festival of the winter descent, on the full moon of Mangsir.', 'मंसिर पूर्णिमामा पर्ने, किरातहरूको जाडोतिर बेंसी झर्ने पर्व।'),
    [
      'Udhauli marks the season when people and herds move down from the hills to warmer valleys and the harvest is gathered in. Kirat Rai, Limbu, Yakkha and Sunuwar communities give thanks to nature and their ancestors.',
      'Its partner is Ubhauli in Baisakh, the move back up. Both are celebrated with the Sakela or Sakewa dance in a circle.',
    ],
    [
      'उधौली मानिस र वस्तुभाउ पहाडबाट न्यानो बेंसीतिर झर्ने र अन्नबाली भित्र्याउने समयको पर्व हो। किरात राई, लिम्बु, याक्खा र सुनुवार समुदायले प्रकृति र पितृप्रति आभार प्रकट गर्छन्।',
      'यसको जोडी वैशाखको उभौली हो, जब फेरि उकालो लागिन्छ। दुवैमा घेरा बनाएर साकेला वा साकेवा नाच नाचिन्छ।',
    ],
    [f('who', 'Kirat communities', 'किरात समुदाय')],
  ),
  'Ubhauli Parva': x(
    t('The Kirat festival of the spring ascent, on the full moon of Baisakh.', 'वैशाख पूर्णिमामा पर्ने, किरातहरूको उकालो लाग्ने पर्व।'),
    [
      'Ubhauli marks the season when people and herds move back up to the hills and planting begins. Kirat Rai, Limbu, Yakkha and Sunuwar communities pray to nature for a good year.',
      'Its partner is Udhauli in Mangsir, the move down. Both are celebrated with the Sakela or Sakewa dance in a circle.',
    ],
    [
      'उभौली मानिस र वस्तुभाउ फेरि पहाडतिर उक्लने र खेती सुरु गर्ने समयको पर्व हो। किरात राई, लिम्बु, याक्खा र सुनुवार समुदायले राम्रो वर्षका लागि प्रकृतिसँग प्रार्थना गर्छन्।',
      'यसको जोडी मंसिरको उधौली हो, जब बेंसी झरिन्छ। दुवैमा घेरा बनाएर साकेला वा साकेवा नाच नाचिन्छ।',
    ],
    [f('who', 'Kirat communities', 'किरात समुदाय')],
  ),
  'Jyapu Diwas': x(
    t('A day honouring the Jyapu, the Newar farming community of the Kathmandu Valley.', 'काठमाडौं उपत्यकाका नेवार किसान समुदाय, ज्यापूलाई सम्मान गर्ने दिन।'),
    [
      'Jyapu Diwas falls on Yomari Punhi, when the rice harvest is in. Jyapu families, the farmers of the valley for centuries, celebrate their culture with processions in traditional dress, music and food.',
    ],
    [
      'ज्यापू दिवस धान भित्र्याइसकेपछिको योमरी पुन्हीमा पर्छ। शताब्दियौंदेखि उपत्यकाका किसान रहेका ज्यापू परिवारहरू परम्परागत पोशाक, बाजा र खानासहित र्‍याली गरेर आफ्नो संस्कृति मनाउँछन्।',
    ],
    [f('who', 'Newar community', 'नेवार समुदाय')],
  ),
  'Dhanya Poornima': x(
    t('The Mangsir full moon as a thanksgiving for the new grain.', 'नयाँ अन्नप्रति आभार प्रकट गर्ने मंसिर पूर्णिमा।'),
    [
      'Dhanya means grain. By this full moon the rice harvest is in, and families give thanks for it. The same day is Yomari Punhi for Newars and Udhauli for Kirat communities.',
    ],
    [
      'धान्य भनेको अन्न हो। यो पूर्णिमासम्म धान भित्रिसकेको हुन्छ, र परिवारहरू त्यसप्रति आभार प्रकट गर्छन्। यही दिन नेवारहरूको योमरी पुन्ही र किरातहरूको उधौली पनि हो।',
    ],
  ),
  'Dattatreya Jayanti': x(
    t('The birthday of Dattatreya, on the full moon of Mangsir.', 'मंसिर पूर्णिमामा पर्ने दत्तात्रेयको जन्मोत्सव।'),
    [
      'Dattatreya is worshipped as one form joining Brahma, Vishnu and Shiva, and is often shown with three heads. Devotees fast and visit his temples, such as the Dattatreya temple in Bhaktapur.',
    ],
    [
      'दत्तात्रेयलाई ब्रह्मा, विष्णु र महेश्वर तीनै देवताको संयुक्त रूपमा पुजिन्छ, र प्रायः तीन शिरसहित देखाइन्छ। भक्तहरू व्रत बस्छन् र भक्तपुरको दत्तात्रेय मन्दिर जस्ता मन्दिर जान्छन्।',
    ],
  ),
  'Gita Jayanti': x(
    t('The day the Bhagavad Gita is remembered, on Mangsir Shukla Ekadashi.', 'मंसिर शुक्ल एकादशीमा भगवद्गीता सम्झने दिन।'),
    [
      'Tradition holds that on this day Krishna taught the Bhagavad Gita to Arjuna on the battlefield of Kurukshetra. People read or recite the Gita, and temples hold talks on it.',
      'It falls on the same day as Mokshada Ekadashi, so many also keep the Ekadashi fast.',
    ],
    [
      'परम्परा अनुसार यही दिन कुरुक्षेत्रको रणभूमिमा कृष्णले अर्जुनलाई भगवद्गीताको उपदेश दिएका थिए। मानिसहरू गीता पढ्छन् वा पाठ गर्छन्, र मन्दिरमा गीता प्रवचन हुन्छ।',
      'यो मोक्षदा एकादशीकै दिन पर्ने भएकाले धेरैले एकादशी व्रत पनि बस्छन्।',
    ],
  ),
  'Vivah Panchami': x(
    t('The wedding day of Ram and Sita, on Mangsir Shukla Panchami.', 'मंसिर शुक्ल पञ्चमीमा पर्ने राम र सीताको विवाह दिन।'),
    [
      'Vivah Panchami re-enacts the marriage of Ram and Sita from the Ramayana. Janakpur, Sita’s home, holds the biggest celebration, with a wedding procession and rituals at the Janaki temple over several days.',
    ],
    [
      'विवाह पञ्चमीमा रामायणमा वर्णित राम र सीताको विवाह दोहोर्‍याइन्छ। सीताको माइती जनकपुरमा सबैभन्दा ठूलो उत्सव हुन्छ, जहाँ जानकी मन्दिरमा धेरै दिनसम्म जन्ती र विवाहका विधि गरिन्छ।',
    ],
    [f('where', 'Janakpur above all', 'विशेषगरी जनकपुर')],
  ),
  'Mha Puja': x(
    t('The Newar worship of one’s own body and spirit, on the Nepal Sambat New Year.', 'नेपाल संवत्को नयाँ वर्षमा गरिने, आफ्नै शरीर र आत्माको नेवारी पूजा।'),
    [
      'On Mha Puja each member of the family sits before a mandala drawn for them, and the household worships the self for health and long life in the year ahead. A festive meal follows.',
      'It falls on Kartik Shukla Pratipada during Tihar, the first day of the Nepal Sambat year.',
    ],
    [
      'म्हपूजामा परिवारका हरेक सदस्य आफ्नै लागि बनाइएको मण्डलअगाडि बस्छन्, र आउँदो वर्ष स्वस्थ र दीर्घायु होस् भनी आफ्नै पूजा गरिन्छ। त्यसपछि भोज हुन्छ।',
      'यो तिहारमा कार्तिक शुक्ल प्रतिपदाका दिन पर्छ, जुन नेपाल संवत्को पहिलो दिन हो।',
    ],
    [f('who', 'Newar community', 'नेवार समुदाय'), TIHAR],
  ),
  'Nepal Sambat New Year': x(
    t('The first day of Nepal Sambat, the lunar era that began in 879 AD.', 'इस्वी ८७९ मा सुरु भएको चान्द्र संवत्, नेपाल संवत्को पहिलो दिन।'),
    [
      'Nepal Sambat begins on Kartik Shukla Pratipada, the day of Mha Puja during Tihar. Tradition credits Sankhadhar Sakhwa, a merchant of Kathmandu, with starting the era by paying off the people’s debts.',
      'The day is marked with rallies, music and cultural programmes, especially by the Newar community.',
    ],
    [
      'नेपाल संवत् तिहारको म्हपूजाको दिन, कार्तिक शुक्ल प्रतिपदाबाट सुरु हुन्छ। परम्परा अनुसार काठमाडौंका व्यापारी शंखधर साख्वाले जनताको ऋण तिरिदिएर यो संवत् चलाएका थिए।',
      'यो दिन विशेषगरी नेवार समुदायले र्‍याली, बाजा र सांस्कृतिक कार्यक्रमसहित मनाउँछ।',
    ],
    [TIHAR],
  ),
  'Goru Puja': x(
    t('The Tihar day when oxen are worshipped, on Kartik Shukla Pratipada.', 'कार्तिक शुक्ल प्रतिपदामा गोरुको पूजा गरिने तिहारको दिन।'),
    [
      'Farmers thank the oxen that plough their fields with garlands, tika and good food. Many also make a small hill of cow dung for Govardhan Puja, remembering Krishna lifting Govardhan hill.',
    ],
    [
      'खेत जोत्ने गोरुलाई किसानहरूले माला, टीका र मीठो खाना दिएर आभार प्रकट गर्छन्। धेरैले कृष्णले गोवर्धन पर्वत उचालेको सम्झनामा गोबरको सानो डाँडो बनाएर गोवर्धन पूजा पनि गर्छन्।',
    ],
    [TIHAR],
  ),
  'Narak Chaturdashi': x(
    t('Kartik Krishna Chaturdashi, the day Krishna defeated the demon Narakasura.', 'कृष्णले नरकासुरलाई परास्त गरेको दिन, कार्तिक कृष्ण चतुर्दशी।'),
    [
      'The day celebrates good overcoming evil. In Nepal it falls during Tihar, usually on the same day as Kukur Tihar, when dogs are honoured.',
    ],
    [
      'यो दिन असत्यमाथि सत्यको जित मनाइन्छ। नेपालमा यो तिहारभित्र, प्रायः कुकुर तिहारकै दिन पर्छ।',
    ],
    [TIHAR],
  ),
  'Dhanteras': x(
    t('Dhantrayodashi, two days before Laxmi Puja, when people buy gold, silver or new utensils.', 'लक्ष्मी पूजाभन्दा दुई दिनअघिको धनत्रयोदशी, जुन दिन सुन, चाँदी वा नयाँ भाँडा किनिन्छ।'),
    [
      'Dhanteras falls on Kartik Krishna Trayodashi. Buying metal on this day is believed to bring prosperity, and some worship Dhanvantari, the god of medicine.',
    ],
    [
      'धनतेरस कार्तिक कृष्ण त्रयोदशीमा पर्छ। यो दिन धातु किन्दा समृद्धि आउँछ भन्ने विश्वास छ, र कतिपयले आयुर्वेदका देवता धन्वन्तरिको पूजा गर्छन्।',
    ],
    [f('also', 'Dhantrayodashi', 'धनत्रयोदशी')],
  ),
  'Dashain holiday': x(
    t('An extra public holiday during Dashain.', 'दशैंका बेला दिइने थप सार्वजनिक बिदा।'),
    [
      'The government adds holidays around the main days of Dashain so people can travel home, receive tika from elders and spend time with family.',
    ],
    [
      'मानिसहरू घर जान, ठूलाबडाबाट टीका थाप्न र परिवारसँग समय बिताउन सकून् भनेर सरकारले दशैंका मुख्य दिनवरिपरि थप बिदा दिन्छ।',
    ],
    [DASHAIN],
  ),
  'Tihar holiday': x(
    t('An extra public holiday during Tihar.', 'तिहारका बेला दिइने थप सार्वजनिक बिदा।'),
    [
      'The government adds holidays around the main days of Tihar so families can celebrate Laxmi Puja, Mha Puja and Bhai Tika together.',
    ],
    [
      'परिवारले लक्ष्मी पूजा, म्हपूजा र भाइटीका सँगै मनाउन सकून् भनेर सरकारले तिहारका मुख्य दिनवरिपरि थप बिदा दिन्छ।',
    ],
    [TIHAR],
  ),
  'Dhanu Sankranti': x(
    t('The day the sun enters Dhanu (Sagittarius), which begins the month of Poush.', 'सूर्य धनु राशिमा प्रवेश गर्ने दिन, जसबाट पुस महिना सुरु हुन्छ।'),
    [
      'Each Sankranti is the sun moving into a new sign of the sidereal zodiac, and in the Bikram Sambat calendar it starts a new month. Poush is traditionally a quiet month without weddings.',
    ],
    [
      'हरेक संक्रान्तिमा सूर्य निरयन राशिचक्रको नयाँ राशिमा सर्छ, र विक्रम संवत्मा नयाँ महिना सुरु हुन्छ। पुसलाई परम्परागत रूपमा विवाह नहुने शान्त महिना मानिन्छ।',
    ],
  ),
  'Kwati Punhi': x(
    t('The Newar name for the Shrawan full moon, when kwati soup is eaten.', 'श्रावण पूर्णिमाको नेवारी नाम, जुन दिन क्वाँटी खाइन्छ।'),
    [
      'Kwati is a soup of many sprouted beans, eaten to warm and strengthen the body at the end of the monsoon. The same full moon is Janai Purnima and Raksha Bandhan.',
    ],
    [
      'क्वाँटी धेरै थरी टुसा उमारिएका गेडागुडीको झोल हो, जसलाई वर्षायामको अन्त्यतिर शरीर न्यानो र बलियो बनाउन खाइन्छ। यही पूर्णिमा जनै पूर्णिमा र रक्षाबन्धन पनि हो।',
    ],
    [f('food', 'Kwati, sprouted bean soup', 'क्वाँटी, टुसा उमारिएको गेडागुडीको झोल')],
  ),
  'Raksha Bandhan': x(
    t('The Shrawan full moon when sisters tie a rakhi on their brothers’ wrists.', 'दिदीबहिनीले दाजुभाइको नाडीमा राखी बाँध्ने श्रावण पूर्णिमा।'),
    [
      'The rakhi is a thread of protection and affection. Brothers give gifts in return. In Nepal the same day is Janai Purnima, when a sacred thread is tied for protection.',
    ],
    [
      'राखी सुरक्षा र मायाको धागो हो। बदलामा दाजुभाइले उपहार दिन्छन्। नेपालमा यही दिन जनै पूर्णिमा पनि हो, जुन दिन रक्षाका लागि डोरो बाँधिन्छ।',
    ],
  ),
  'Nag Panchami': x(
    t('Shrawan Shukla Panchami, when the nagas, serpent deities, are worshipped.', 'नाग देवताको पूजा गरिने श्रावण शुक्ल पञ्चमी।'),
    [
      'Households paste a picture of the nagas above the main door and offer milk and flowers, asking for protection and good rain. Nagas are believed to guard water and the earth.',
    ],
    [
      'घरघरमा मूल ढोकामाथि नागको चित्र टाँसिन्छ र दूध र फूल चढाएर रक्षा र राम्रो वर्षाको कामना गरिन्छ। नागलाई पानी र धर्तीको रक्षक मानिन्छ।',
    ],
  ),
  'Jitiya Parva': x(
    t('The Jitiya fast kept by mothers in Mithila and among the Tharu for their children.', 'मिथिला र थारू समुदायमा आमाहरूले सन्तानका लागि बस्ने जितिया व्रत।'),
    [
      'Mothers fast, often without water, for the long life and wellbeing of their children, and break the fast the next day. It falls on Ashwin Krishna Ashtami.',
    ],
    [
      'आमाहरू सन्तानको दीर्घायु र कल्याणका लागि प्रायः निर्जला व्रत बस्छन् र भोलिपल्ट व्रत तोड्छन्। यो आश्विन कृष्ण अष्टमीमा पर्छ।',
    ],
    [f('who', 'Mithila and Tharu communities', 'मिथिला र थारू समुदाय')],
  ),
  'Gaura Parva': x(
    t('The festival of Gaura (Parvati) and Maheshwar (Shiva) in Sudurpashchim.', 'सुदूरपश्चिममा मनाइने गौरा (पार्वती) र महेश्वर (शिव) को पर्व।'),
    [
      'Women fast and soak five kinds of grain, called biruda, which are blessed and shared. Over several days people sing and dance the deuda, and Gaura is welcomed as a daughter returning home.',
    ],
    [
      'महिलाहरू व्रत बस्छन् र पाँच थरी अन्न भिजाएर बिरुडा बनाउँछन्, जसलाई पूजा गरी प्रसादका रूपमा बाँडिन्छ। धेरै दिनसम्म देउडा गाइन्छ र नाचिन्छ, र गौरालाई माइत फर्केकी चेलीका रूपमा स्वागत गरिन्छ।',
    ],
    [f('where', 'Sudurpashchim and Karnali', 'सुदूरपश्चिम र कर्णाली')],
  ),
  'Bhoto Jatra': x(
    t('The close of the Rato Machhindranath chariot festival in Lalitpur.', 'ललितपुरको रातो मछिन्द्रनाथ रथयात्राको समापन।'),
    [
      'At Jawalakhel a jewelled vest, the bhoto, is held up from the chariot for everyone to see. Legend tells of a dispute over who owned it, so it is shown to the public year after year.',
      'Rato Machhindranath is worshipped as a giver of rain, and the festival comes before the planting season.',
    ],
    [
      'जावलाखेलमा रथबाट रत्नजडित भोटो सबैले देख्ने गरी देखाइन्छ। भोटो कसको हो भन्ने विवादको कथा छ, त्यसैले वर्षेनि यसलाई जनतालाई देखाइन्छ।',
      'रातो मछिन्द्रनाथलाई वर्षा दिने देवताका रूपमा पुजिन्छ, र यो जात्रा रोपाइँअघि पर्छ।',
    ],
    [f('where', 'Jawalakhel, Lalitpur', 'जावलाखेल, ललितपुर')],
  ),
  'Biska Jatra': x(
    t('Bhaktapur’s festival around the Nepali New Year.', 'नेपाली नयाँ वर्षवरिपरि मनाइने भक्तपुरको जात्रा।'),
    [
      'Huge chariots of Bhairav and Bhadrakali are pulled through Bhaktapur, and neighbourhoods compete to drag them their way. A tall pole, the yosin, is raised and then pulled down to mark the turn of the year.',
    ],
    [
      'भक्तपुरमा भैरव र भद्रकालीका ठूला रथ तानिन्छन्, र टोलहरूबीच रथ आफूतिर तान्ने होड चल्छ। वर्ष फेरिएको चिनोका रूपमा अग्लो लिंगो (योसिं) ठड्याइन्छ र ढालिन्छ।',
    ],
    [f('where', 'Bhaktapur', 'भक्तपुर'), f('also', 'Bisket Jatra', 'बिस्केट जात्रा')],
  ),
  'Mata Tirtha Aunsi': x(
    t('Nepali Mother’s Day, on the new moon of Baisakh.', 'वैशाख औंसीमा पर्ने नेपाली आमाको मुख हेर्ने दिन।'),
    [
      'Children visit their mothers with sweets and gifts and look upon her face, a custom called aamako mukh herne. Those whose mothers have died bathe and offer prayers at Matatirtha in Kathmandu.',
    ],
    [
      'छोराछोरी मिठाई र उपहार लिएर आमाकहाँ जान्छन् र आमाको मुख हेर्छन्। आमा बित्नुभएकाहरू काठमाडौंको मातातीर्थमा स्नान गरेर श्रद्धाञ्जली दिन्छन्।',
    ],
    [f('also', 'Aamako Mukh Herne Din', 'आमाको मुख हेर्ने दिन')],
  ),
  'Chandi Purnima': x(
    t('The full moon of Baisakh, when the goddess Chandi is worshipped.', 'देवी चण्डीको पूजा गरिने वैशाख पूर्णिमा।'),
    [
      'Devotees worship Chandi, a fierce form of the goddess. The same full moon is Buddha Jayanti, and Kirat communities celebrate Ubhauli.',
    ],
    [
      'भक्तहरू देवीको उग्र रूप चण्डीको पूजा गर्छन्। यही पूर्णिमा बुद्ध जयन्ती हो, र किरात समुदाय उभौली मनाउँछ।',
    ],
  ),
  'Guru Nanak Jayanti': x(
    t('The birthday of Guru Nanak, the founder of Sikhism, on the full moon of Kartik.', 'कार्तिक पूर्णिमामा पर्ने सिख धर्मका संस्थापक गुरु नानकको जन्मोत्सव।'),
    [
      'Sikhs read the Guru Granth Sahib, sing hymns and serve a free community meal, the langar, to everyone who comes. In Kathmandu the gurdwara at Kupondole is the centre of the day.',
    ],
    [
      'सिखहरू गुरु ग्रन्थ साहिब पढ्छन्, भजन गाउँछन् र आउने सबैलाई निःशुल्क सामूहिक भोजन, लङ्गर खुवाउँछन्। काठमाडौंमा कुपण्डोलको गुरुद्वारा यस दिनको मुख्य केन्द्र हो।',
    ],
    [f('who', 'Sikhs', 'सिख')],
  ),
  'Guru Gobind Singh Jayanti': x(
    t('The birthday of Guru Gobind Singh, the tenth Sikh Guru.', 'दशौं सिख गुरु, गुरु गोविन्द सिंहको जन्मोत्सव।'),
    [
      'Guru Gobind Singh, born in 1666, founded the Khalsa and named the Guru Granth Sahib as the Guru after him. Sikhs gather at gurdwaras for hymns, readings and langar.',
    ],
    [
      'सन् १६६६ मा जन्मेका गुरु गोविन्द सिंहले खालसाको स्थापना गरे र आफूपछि गुरु ग्रन्थ साहिबलाई नै गुरु घोषणा गरे। सिखहरू गुरुद्वारामा भजन, पाठ र लङ्गरका लागि भेला हुन्छन्।',
    ],
    [f('who', 'Sikhs', 'सिख')],
  ),
  'Gyalpo Lhosar': x(
    t('The Tibetan and Sherpa New Year.', 'तिब्बती र शेर्पा समुदायको नयाँ वर्ष।'),
    [
      'Families clean their homes, hang new prayer flags and visit monasteries such as Boudha. Relatives and friends share food and drink and greet each other with khata scarves.',
    ],
    [
      'परिवारहरू घर सफा गर्छन्, नयाँ लुङ्दर टाँग्छन् र बौद्ध जस्ता गुम्बा जान्छन्। आफन्त र साथीहरू खानपान गर्छन् र खादा ओढाएर शुभकामना दिन्छन्।',
    ],
    [f('who', 'Sherpa and Tibetan communities', 'शेर्पा र तिब्बती समुदाय')],
  ),
  'Sonam Lhosar': x(
    t('The Tamang New Year, on Magh Shukla Pratipada.', 'माघ शुक्ल प्रतिपदामा पर्ने तामाङ समुदायको नयाँ वर्ष।'),
    [
      'Tamang families visit monasteries, raise prayer flags and gather in traditional dress for songs and the tamang selo. In Kathmandu many meet at Tundikhel and Boudha.',
    ],
    [
      'तामाङ परिवारहरू गुम्बा जान्छन्, लुङ्दर टाँग्छन् र परम्परागत पोशाकमा गीत र तामाङ सेलोका लागि भेला हुन्छन्। काठमाडौंमा धेरैजना टुँडिखेल र बौद्धमा भेटिन्छन्।',
    ],
    [f('who', 'Tamang community', 'तामाङ समुदाय')],
  ),
  'Tol Lhosar': x(
    t('The Tamu (Gurung) New Year, on Poush 15.', 'पुस १५ मा पर्ने तमु (गुरुङ) समुदायको नयाँ वर्ष।'),
    [
      'Gurung communities welcome the new year in their traditional calendar with gatherings in traditional dress, songs, dances and feasts. Pokhara and Kathmandu hold large celebrations.',
    ],
    [
      'गुरुङ समुदायले आफ्नो परम्परागत पात्रोको नयाँ वर्ष परम्परागत पोशाक, गीत, नाच र भोजसहित स्वागत गर्छ। पोखरा र काठमाडौंमा ठूला कार्यक्रम हुन्छन्।',
    ],
    [f('who', 'Gurung community', 'गुरुङ समुदाय'), f('also', 'Tamu Lhosar', 'तमु ल्होसार')],
  ),
  'Rashtriya Ekata Diwas': x(
    t('National Unity Day, the birth anniversary of King Prithvi Narayan Shah.', 'राजा पृथ्वीनारायण शाहको जन्मजयन्ती, राष्ट्रिय एकता दिवस।'),
    [
      'Prithvi Narayan Shah, King of Gorkha, unified many small states into modern Nepal in the 18th century. The day is marked with programmes on national unity.',
    ],
    [
      'गोरखाका राजा पृथ्वीनारायण शाहले अठारौं शताब्दीमा धेरै साना राज्यलाई एकीकरण गरी आधुनिक नेपाल बनाए। यो दिन राष्ट्रिय एकतासम्बन्धी कार्यक्रम गरी मनाइन्छ।',
    ],
    [f('also', 'Prithvi Jayanti', 'पृथ्वी जयन्ती')],
  ),
  'Kavi Shiromani Lekhnath Jayanti': x(
    t('The birth anniversary of Lekhnath Paudyal, the first Kavi Shiromani of Nepali poetry.', 'नेपाली कविताका पहिलो कविशिरोमणि लेखनाथ पौड्यालको जन्मजयन्ती।'),
    [
      'Lekhnath Paudyal was a poet known for refined classical Nepali verse, including Tarun Tapasi. He was honoured with the title Kavi Shiromani, crown of poets. Literary groups mark the day with readings.',
    ],
    [
      'लेखनाथ पौड्याल परिष्कृत शास्त्रीय नेपाली कविताका लागि चिनिन्छन्, जसमा तरुण तपसी पनि पर्छ। उनलाई कविशिरोमणि उपाधिले सम्मान गरिएको थियो। साहित्यिक संस्थाहरू यो दिन कविता वाचन गरेर मनाउँछन्।',
    ],
  ),
  'Araniko Memorial Day': x(
    t('A day honouring Araniko, the 13th-century Nepali artist and architect.', 'तेह्रौं शताब्दीका नेपाली कलाकार र वास्तुविद् अरनिकोलाई सम्मान गर्ने दिन।'),
    [
      'Araniko of Patan went to the court of Kublai Khan and designed the White Stupa in Beijing. He is remembered as a symbol of Nepali craftsmanship and of friendship between Nepal and China.',
    ],
    [
      'पाटनका अरनिको कुब्लाई खानको दरबार पुगे र बेइजिङको सेतो स्तूपको डिजाइन गरे। उनलाई नेपाली कला कौशल र नेपाल चीन मित्रताको प्रतीकका रूपमा सम्झिइन्छ।',
    ],
  ),
  'National Children\'s Day': x(
    t('A day for children and their rights in Nepal.', 'नेपालमा बालबालिका र तिनका अधिकारका लागि मनाइने दिन।'),
    [
      'Schools and organisations hold programmes, competitions and awareness events about children’s rights, education and safety.',
    ],
    [
      'विद्यालय र संस्थाहरूले बालअधिकार, शिक्षा र सुरक्षाबारे कार्यक्रम, प्रतियोगिता र सचेतना कार्यक्रम गर्छन्।',
    ],
  ),
  'National Poshak Day': x(
    t('A day to wear Nepal’s traditional national dress.', 'नेपालको परम्परागत राष्ट्रिय पोशाक लगाउने दिन।'),
    [
      'People wear daura suruwal with a topi, and gunyu cholo or sari, to offices and events, celebrating Nepali dress and the people who make it.',
    ],
    [
      'मानिसहरू कार्यालय र कार्यक्रममा टोपीसहित दौरा सुरुवाल, र गुन्यू चोलो वा सारी लगाउँछन्, र नेपाली पोशाक र त्यसका निर्मातालाई सम्मान गर्छन्।',
    ],
  ),
  'Topi Day': x(
    t('A day to wear the Nepali topi.', 'नेपाली टोपी लगाउने दिन।'),
    [
      'People wear the dhaka or bhadgaunle topi as a sign of Nepali identity, and many share photos of it with friends abroad.',
    ],
    [
      'नेपाली पहिचानको चिनोका रूपमा मानिसहरू ढाका वा भादगाउँले टोपी लगाउँछन्, र धेरैले विदेशमा रहेका साथीहरूसँग फोटो साटासाट गर्छन्।',
    ],
  ),
  'International Migrants Day': x(
    t('The UN day for the rights of migrants, on December 18.', 'डिसेम्बर १८ मा पर्ने आप्रवासीका अधिकारसम्बन्धी संयुक्त राष्ट्रसंघीय दिवस।'),
    [
      'Millions of Nepalis work abroad, and the day draws attention to their safety, rights and contribution. Programmes are held in Nepal and in destination countries.',
    ],
    [
      'लाखौं नेपाली विदेशमा काम गर्छन्, र यो दिनले उनीहरूको सुरक्षा, अधिकार र योगदानमा ध्यान खिच्छ। नेपाल र गन्तव्य देशमा कार्यक्रम गरिन्छ।',
    ],
  ),
  'Gorakhkali Puja': x(
    t('Worship of Gorakhkali, the goddess of Gorkha.', 'गोरखाकी देवी गोरखकालीको पूजा।'),
    [
      'Gorakhkali is a form of Kali, honoured at her temple in Gorkha as the guardian goddess of the old Gorkha kingdom. Devotees gather there for worship and offerings.',
    ],
    [
      'गोरखकाली कालीको एक रूप हुन्, जसलाई पुरानो गोरखा राज्यकी रक्षक देवीका रूपमा गोरखाको मन्दिरमा पुजिन्छ। भक्तहरू त्यहाँ पूजा र भेटीका लागि भेला हुन्छन्।',
    ],
    [f('where', 'Gorkha', 'गोरखा')],
  ),
  'National Bhakka Day': x(
    t('A day celebrating bhakka, the steamed rice cake of the Terai winter.', 'तराईको जाडोमा खाइने भाप दिएर पकाइने चामलको परिकार, भक्काको दिवस।'),
    [
      'Bhakka is made from fresh rice flour steamed over a pot, and is eaten hot on cold mornings, mostly by Tharu and other Terai communities. The day promotes it as part of Nepal’s food heritage.',
    ],
    [
      'भक्का नयाँ चामलको पिठोलाई भाँडोमाथि भापमा पकाएर बनाइन्छ, र विशेषगरी थारू र तराईका अन्य समुदायले जाडोको बिहान तातो तातो खान्छन्। यो दिवसले यसलाई नेपाली खाना सम्पदाको अंशका रूपमा प्रवर्द्धन गर्छ।',
    ],
    [f('food', 'Bhakka', 'भक्का')],
  ),
  'Nepal Astrology Council Establishment Day': x(
    t('The founding day of the Nepal Jyotish Parishad, a council of astrologers.', 'ज्योतिषीहरूको संस्था, नेपाल ज्योतिष परिषद्को स्थापना दिवस।'),
    [
      'The council brings together astrologers and panchang makers in Nepal. It marks its founding day with gatherings and programmes on jyotish.',
    ],
    [
      'यो परिषद्ले नेपालका ज्योतिषी र पञ्चाङ्ग निर्माताहरूलाई एकै ठाउँमा ल्याउँछ। स्थापना दिवसमा भेला र ज्योतिषसम्बन्धी कार्यक्रम गरिन्छ।',
    ],
  ),
  'World Meditation Day': x(
    t('The UN day for meditation, on December 21.', 'डिसेम्बर २१ मा पर्ने संयुक्त राष्ट्रसंघीय विश्व ध्यान दिवस।'),
    [
      'The United Nations declared the day in 2024, with Nepal among the countries that proposed it. Centres hold group meditation sessions open to all.',
    ],
    [
      'संयुक्त राष्ट्रसंघले सन् २०२४ मा यो दिवस घोषणा गरेको हो, र प्रस्ताव गर्ने देशहरूमा नेपाल पनि थियो। ध्यान केन्द्रहरूले सबैका लागि खुला सामूहिक ध्यान गराउँछन्।',
    ],
  ),
}

/** Keyed by festivalKey(en) of every festival in src/lib/festivals.ts. */
export const FESTIVALS: Record<string, Explainer> = Object.fromEntries(
  Object.entries(BY_NAME).map(([en, e]) => [festivalKey(en), e]),
)

// Tithis. Index 0-14: Shukla Pratipada to Purnima. 15-29: Krishna Pratipada to Aunsi.

const SHUKLA = t('Shukla paksha, the bright half', 'शुक्ल पक्ष, उज्यालो पक्ष')
const KRISHNA = t('Krishna paksha, the dark half', 'कृष्ण पक्ष, अँध्यारो पक्ष')
const pakshaFact = (shukla: boolean): Fact => ({ label: t('Paksha', 'पक्ष'), value: shukla ? SHUKLA : KRISHNA })

function tithi(shukla: boolean, summary: Text, en: string[], ne: string[], extra?: Fact): Explainer {
  return x(summary, en, ne, extra ? [pakshaFact(shukla), extra] : [pakshaFact(shukla)])
}

const WAX = t(
  'The moon is waxing, growing a little brighter each night.',
  'चन्द्रमा बढ्दै छ, हरेक रात अलि बढी उज्यालो हुँदै।',
)
const WANE = t(
  'The moon is waning, rising later and growing thinner each night.',
  'चन्द्रमा घट्दै छ, हरेक रात अलि ढिलो उदाउँदै र पातलिँदै।',
)

/** Index 0 to 29 matching tithiName. */
export const TITHIS: readonly Explainer[] = [
  // Shukla paksha
  tithi(true,
    t('The first day of the bright half, right after the new moon.', 'औंसीपछिको पहिलो दिन, उज्यालो पक्षको सुरु।'),
    ['Pratipada means "first". The moon has just left the sun, too close to be seen.', 'Dashain begins on the Shukla Pratipada of Ashwin with Ghatasthapana, and Govardhan Puja and the Nepal Sambat New Year fall on the Shukla Pratipada of Kartik.'],
    ['प्रतिपदा भनेको पहिलो हो। चन्द्रमा भर्खर सूर्यबाट छुट्दै छ, देखिन सक्ने गरी टाढा भइसकेको छैन।', 'आश्विन शुक्ल प्रतिपदामा घटस्थापनासँगै दशैं सुरु हुन्छ, र कार्तिक शुक्ल प्रतिपदामा गोवर्धन पूजा र नेपाल संवत्‌को नयाँ वर्ष पर्छ।'],
  ),
  tithi(true,
    t('The second day of the bright half. A thin crescent may appear after sunset.', 'उज्यालो पक्षको दोस्रो दिन। साँझ पातलो जून देखिन सक्छ।'),
    ['Dwitiya means "second". On a clear evening a thin crescent can often be seen low in the west after sunset.', 'Bhai Tika, the last day of Tihar, falls on the Shukla Dwitiya of Kartik.'],
    ['द्वितीया भनेको दोस्रो हो। सफा आकाशमा सूर्यास्तपछि पश्चिमतिर पातलो जून देखिन सक्छ।', 'तिहारको अन्तिम दिन भाइटीका कार्तिक शुक्ल द्वितीयामा पर्छ।'],
  ),
  tithi(true,
    t('The third day of the bright half, known for Teej and Akshaya Tritiya.', 'उज्यालो पक्षको तेस्रो दिन, तीज र अक्षय तृतीयाका लागि चिनिने।'),
    ['Tritiya means "third". ' + WAX.en, 'Hartalika Teej falls on the Shukla Tritiya of Bhadra. Akshaya Tritiya, in Baisakh, is widely held to be a lucky day for new beginnings.'],
    ['तृतीया भनेको तेस्रो हो। ' + WAX.ne, 'हरितालिका तीज भाद्र शुक्ल तृतीयामा पर्छ। वैशाखको अक्षय तृतीयालाई नयाँ काम थाल्न शुभ दिन मानिन्छ।'],
  ),
  tithi(true,
    t('The fourth day of the bright half, linked with Ganesh.', 'उज्यालो पक्षको चौथो दिन, गणेशसँग जोडिएको।'),
    ['Chaturthi means "fourth". Each Chaturthi is linked with Ganesh, the remover of obstacles, and some devotees fast or visit his temples.', 'In the Kathmandu Valley, the Newar festival Chatha is held on the Shukla Chaturthi of Bhadra, when the moon is worshipped.'],
    ['चतुर्थी भनेको चौथो हो। हरेक चतुर्थी विघ्नहर्ता गणेशसँग जोडिन्छ, र कतिपय भक्त व्रत बस्छन् वा गणेश मन्दिर जान्छन्।', 'काठमाडौं उपत्यकामा भाद्र शुक्ल चतुर्थीमा नेवार पर्व चथा मनाइन्छ, जसमा चन्द्रमाको पूजा हुन्छ।'],
  ),
  tithi(true,
    t('The fifth day of the bright half: Nag Panchami, Rishi Panchami, Basanta Panchami.', 'उज्यालो पक्षको पाँचौं दिन: नाग पञ्चमी, ऋषि पञ्चमी, वसन्त पञ्चमी।'),
    ['Panchami means "fifth". Several well known days fall on a Shukla Panchami.', 'Nag Panchami in Shrawan honours the serpent gods with pictures of nagas over the door. Rishi Panchami comes in Bhadra, and Basanta Panchami, Saraswati’s day, in Magh.'],
    ['पञ्चमी भनेको पाँचौं हो। धेरै चिनिएका पर्व शुक्ल पञ्चमीमा पर्छन्।', 'श्रावणको नाग पञ्चमीमा ढोकामाथि नागको चित्र टाँसी नाग पूजा गरिन्छ। भाद्रमा ऋषि पञ्चमी र माघमा सरस्वतीको दिन वसन्त पञ्चमी पर्छ।'],
  ),
  tithi(true,
    t('The sixth day of the bright half, the day of Chhath in Kartik.', 'उज्यालो पक्षको छैटौं दिन, कार्तिकमा छठ पर्ने।'),
    ['Shashthi means "sixth". ' + WAX.en, 'Chhath, the Terai’s great festival of the Sun, centres on the Shukla Shashthi of Kartik. Newar families mark Sithi Nakha on the Shukla Shashthi of Jestha, cleaning wells and water spouts.'],
    ['षष्ठी भनेको छैटौं हो। ' + WAX.ne, 'तराईको सूर्य उपासनाको ठूलो पर्व छठ कार्तिक शुक्ल षष्ठीमा केन्द्रित हुन्छ। नेवार समुदाय जेठ शुक्ल षष्ठीमा सिथि नखः मनाउँछ र इनार, धारा सफा गर्छ।'],
  ),
  tithi(true,
    t('The seventh day of the bright half, the day of Fulpati in Dashain.', 'उज्यालो पक्षको सातौं दिन, दशैंमा फूलपाती पर्ने।'),
    ['Saptami means "seventh". Around now the moon is close to half full.', 'Fulpati, when sacred flowers and leaves are brought in, falls on the Shukla Saptami of Ashwin.'],
    ['सप्तमी भनेको सातौं हो। यतिबेला चन्द्रमा आधा जस्तो देखिन्छ।', 'पवित्र फूलपाती भित्र्याइने दिन आश्विन शुक्ल सप्तमीमा पर्छ।'],
  ),
  tithi(true,
    t('The eighth day of the bright half, a day for the goddess Durga.', 'उज्यालो पक्षको आठौं दिन, दुर्गा भवानीको दिन।'),
    ['Ashtami means "eighth". Shukla Ashtami is closely tied to Durga and other forms of the goddess.', 'Maha Ashtami of Dashain is the Shukla Ashtami of Ashwin. Some devotees fast on Shukla Ashtami through the year. Krishna Ashtami, in the dark half, has different associations.'],
    ['अष्टमी भनेको आठौं हो। शुक्ल अष्टमी दुर्गा र देवीका अरू रूपसँग नजिक जोडिन्छ।', 'दशैंको महाअष्टमी आश्विन शुक्ल अष्टमी हो। कतिपय भक्त वर्षभरि शुक्ल अष्टमीमा व्रत बस्छन्। कृष्ण पक्षको अष्टमीको महत्त्व भने फरक छ।'],
  ),
  tithi(true,
    t('The ninth day of the bright half: Ram Navami and Maha Navami.', 'उज्यालो पक्षको नवौं दिन: रामनवमी र महानवमी।'),
    ['Navami means "ninth". ' + WAX.en, 'Ram Navami falls on the Shukla Navami of Chaitra, and Maha Navami of Dashain on the Shukla Navami of Ashwin.'],
    ['नवमी भनेको नवौं हो। ' + WAX.ne, 'रामनवमी चैत्र शुक्ल नवमीमा र दशैंको महानवमी आश्विन शुक्ल नवमीमा पर्छ।'],
  ),
  tithi(true,
    t('The tenth day of the bright half, home of Vijaya Dashami.', 'उज्यालो पक्षको दसौं दिन, विजया दशमी पर्ने।'),
    ['Dashami means "tenth". Dashami is often counted a good day to start a journey or new work.', 'The Shukla Dashami of Ashwin is Vijaya Dashami, the main tika day of Dashain.'],
    ['दशमी भनेको दसौं हो। दशमीलाई यात्रा वा नयाँ काम थाल्न राम्रो दिन मानिन्छ।', 'आश्विन शुक्ल दशमी नै दशैंको मुख्य टीकाको दिन विजया दशमी हो।'],
  ),
  tithi(true,
    t('The eleventh day of the bright half, a fasting day for Vishnu.', 'उज्यालो पक्षको एघारौं दिन, विष्णुको नाममा व्रत बस्ने दिन।'),
    ['Ekadashi means "eleventh". Both Ekadashis of the month are fasting days for Vishnu. Many people skip rice and grains, and some fast fully.', 'Notable Shukla Ekadashis include Harishayani in Asar, when Vishnu is said to go to sleep, and Haribodhini in Kartik, when he wakes.'],
    ['एकादशी भनेको एघारौं हो। महिनाका दुवै एकादशी विष्णुको व्रतका दिन हुन्। धेरैले चामल र अन्न खाँदैनन्, कोही पूरै व्रत बस्छन्।', 'शुक्ल एकादशीमध्ये असारको हरिशयनी, जब विष्णु सुत्छन् भनिन्छ, र कार्तिकको हरिबोधिनी, जब उठ्छन्, विशेष मानिन्छन्।'],
    f('also', 'Ekadashi fast', 'एकादशी व्रत'),
  ),
  tithi(true,
    t('The twelfth day of the bright half, when the Ekadashi fast is broken.', 'उज्यालो पक्षको बाह्रौं दिन, एकादशीको व्रत तोडिने।'),
    ['Dwadashi means "twelfth". Those who fasted on Ekadashi break the fast this morning, a ritual meal called parana.', WAX.en],
    ['द्वादशी भनेको बाह्रौं हो। एकादशीमा व्रत बसेकाहरूले यो बिहान पारण गरेर व्रत तोड्छन्।', WAX.ne],
  ),
  tithi(true,
    t('The thirteenth day of the bright half, linked with evening Shiva worship.', 'उज्यालो पक्षको तेह्रौं दिन, साँझको शिव पूजासँग जोडिएको।'),
    ['Trayodashi means "thirteenth". The twilight of each Trayodashi is called Pradosh, and many devotees worship Shiva in the evening.', 'The moon is now large and bright, rising in the afternoon.'],
    ['त्रयोदशी भनेको तेह्रौं हो। हरेक त्रयोदशीको साँझलाई प्रदोष भनिन्छ, र धेरै भक्त साँझ शिवको पूजा गर्छन्।', 'चन्द्रमा अब ठूलो र उज्यालो छ, दिउँसै उदाउँछ।'],
  ),
  tithi(true,
    t('The fourteenth day of the bright half, the eve of the full moon.', 'उज्यालो पक्षको चौधौं दिन, पूर्णिमाको अघिल्लो दिन।'),
    ['Chaturdashi means "fourteenth". Shukla Chaturdashi is the day before the full moon, and the moon looks nearly round.', 'Indra Jatra’s main day in Kathmandu falls on the Shukla Chaturdashi of Bhadra. Krishna Chaturdashi, in the dark half, is the one linked with Shiva.'],
    ['चतुर्दशी भनेको चौधौं हो। शुक्ल चतुर्दशी पूर्णिमाको अघिल्लो दिन हो, जून झन्डै पूरै गोलो देखिन्छ।', 'काठमाडौंमा इन्द्रजात्राको मुख्य दिन भाद्र शुक्ल चतुर्दशीमा पर्छ। शिवसँग जोडिने चतुर्दशी भने कृष्ण पक्षको हो।'],
  ),
  tithi(true,
    t('Purnima, the full moon, the last day of the bright half.', 'पूर्णिमा, पूरा जून, उज्यालो पक्षको अन्तिम दिन।'),
    ['On Purnima the moon is full and rises around sunset. Many Hindus and Buddhists count it as a sacred day for prayers, fasting or temple visits.', 'Many festivals fall on a full moon: Buddha Jayanti, Janai Purnima, Kojagrat, Yomari Punhi and Holi among them. Newars call the full moon punhi.'],
    ['पूर्णिमामा चन्द्रमा पूरा हुन्छ र सूर्यास्ततिर उदाउँछ। धेरै हिन्दू र बौद्धहरू यसलाई पूजा, व्रत वा मन्दिर जाने पवित्र दिन मान्छन्।', 'बुद्ध जयन्ती, जनै पूर्णिमा, कोजाग्रत, योमरी पुन्ही र होली जस्ता धेरै पर्व पूर्णिमामा पर्छन्। नेवारहरू पूर्णिमालाई पुन्ही भन्छन्।'],
    f('also', 'Punhi (Newar)', 'पुन्ही (नेवार)'),
  ),
  // Krishna paksha
  tithi(false,
    t('The first day of the dark half, right after the full moon.', 'पूर्णिमापछिको पहिलो दिन, अँध्यारो पक्षको सुरु।'),
    ['Pratipada means "first". From here the moon starts to shrink. ' + WANE.en, 'Gai Jatra falls on the Krishna Pratipada after Janai Purnima.'],
    ['प्रतिपदा भनेको पहिलो हो। यहाँबाट चन्द्रमा घट्न थाल्छ। ' + WANE.ne, 'गाईजात्रा जनै पूर्णिमापछिको कृष्ण प्रतिपदामा पर्छ।'],
  ),
  tithi(false,
    t('The second day of the dark half.', 'अँध्यारो पक्षको दोस्रो दिन।'),
    ['Dwitiya means "second". ' + WANE.en, 'In the dark half, Nepali patros name the month by the purnimanta system, so this Dwitiya may carry the next month’s name.'],
    ['द्वितीया भनेको दोस्रो हो। ' + WANE.ne, 'कृष्ण पक्षमा नेपाली पात्रोले पूर्णिमान्त प्रणाली अनुसार महिनाको नाम दिन्छ, त्यसैले यो द्वितीयामा अर्को महिनाको नाम लेखिएको हुन सक्छ।'],
  ),
  tithi(false,
    t('The third day of the dark half.', 'अँध्यारो पक्षको तेस्रो दिन।'),
    ['Tritiya means "third". ' + WANE.en, 'Few major festivals fall here, but local and family observances vary.'],
    ['तृतीया भनेको तेस्रो हो। ' + WANE.ne, 'ठूला पर्व कमै पर्छन्, तर स्थानीय र पारिवारिक चलन फरक फरक हुन्छन्।'],
  ),
  tithi(false,
    t('The fourth day of the dark half, Sankashti Chaturthi for Ganesh.', 'अँध्यारो पक्षको चौथो दिन, गणेशको संकष्टी चतुर्थी।'),
    ['Chaturthi means "fourth". Krishna Chaturthi is called Sankashti Chaturthi, a day when some devotees fast for Ganesh.', 'The fast is often broken after the moon rises, which in the dark half is late in the evening.'],
    ['चतुर्थी भनेको चौथो हो। कृष्ण चतुर्थीलाई संकष्टी चतुर्थी भनिन्छ, जुन दिन कतिपय भक्त गणेशको व्रत बस्छन्।', 'व्रत प्रायः जून उदाएपछि तोडिन्छ, जुन कृष्ण पक्षमा साँझ ढिलो हुन्छ।'],
  ),
  tithi(false,
    t('The fifth day of the dark half.', 'अँध्यारो पक्षको पाँचौं दिन।'),
    ['Panchami means "fifth". ' + WANE.en, 'The better known Panchami festivals, Nag, Rishi and Basanta Panchami, are all in the bright half.'],
    ['पञ्चमी भनेको पाँचौं हो। ' + WANE.ne, 'चिनिएका पञ्चमी पर्व, नाग, ऋषि र वसन्त पञ्चमी, सबै शुक्ल पक्षमा पर्छन्।'],
  ),
  tithi(false,
    t('The sixth day of the dark half.', 'अँध्यारो पक्षको छैटौं दिन।'),
    ['Shashthi means "sixth". ' + WANE.en, 'Chhath, the best known Shashthi festival, is in the bright half of Kartik.'],
    ['षष्ठी भनेको छैटौं हो। ' + WANE.ne, 'सबैभन्दा चिनिएको षष्ठी पर्व छठ भने कार्तिक शुक्ल पक्षमा पर्छ।'],
  ),
  tithi(false,
    t('The seventh day of the dark half.', 'अँध्यारो पक्षको सातौं दिन।'),
    ['Saptami means "seventh". The moon is near half again, now rising around midnight.', 'Few major festivals fall here, though family and local customs vary.'],
    ['सप्तमी भनेको सातौं हो। चन्द्रमा फेरि आधा जस्तो छ, अब मध्यराततिर उदाउँछ।', 'ठूला पर्व कमै पर्छन्, यद्यपि पारिवारिक र स्थानीय चलन फरक हुन्छन्।'],
  ),
  tithi(false,
    t('The eighth day of the dark half, the night of Krishna’s birth.', 'अँध्यारो पक्षको आठौं दिन, कृष्ण जन्मको रात।'),
    ['Ashtami means "eighth". Krishna Ashtami of Bhadra is Krishna Janmashtami, the birth of Krishna, celebrated at midnight.', 'In many traditions Krishna Ashtami is also a day for Bhairav. Shukla Ashtami, in the bright half, belongs to Durga.'],
    ['अष्टमी भनेको आठौं हो। भाद्र कृष्ण अष्टमी कृष्ण जन्माष्टमी हो, जसमा मध्यरातमा कृष्णको जन्मोत्सव मनाइन्छ।', 'धेरै परम्परामा कृष्ण अष्टमी भैरवको दिन पनि हो। शुक्ल पक्षको अष्टमी भने दुर्गासँग जोडिन्छ।'],
  ),
  tithi(false,
    t('The ninth day of the dark half.', 'अँध्यारो पक्षको नवौं दिन।'),
    ['Navami means "ninth". ' + WANE.en, 'The well known Navamis, Ram Navami and Maha Navami, are both in the bright half.'],
    ['नवमी भनेको नवौं हो। ' + WANE.ne, 'चिनिएका नवमी, रामनवमी र महानवमी, दुवै शुक्ल पक्षमा पर्छन्।'],
  ),
  tithi(false,
    t('The tenth day of the dark half.', 'अँध्यारो पक्षको दसौं दिन।'),
    ['Dashami means "tenth". ' + WANE.en, 'The day before Ekadashi, some devotees eat a single simple meal to prepare for the fast.'],
    ['दशमी भनेको दसौं हो। ' + WANE.ne, 'एकादशीको अघिल्लो दिन कतिपय भक्त व्रतको तयारीमा एक छाक मात्र सादा खाना खान्छन्।'],
  ),
  tithi(false,
    t('The eleventh day of the dark half, a fasting day for Vishnu.', 'अँध्यारो पक्षको एघारौं दिन, विष्णुको नाममा व्रत बस्ने दिन।'),
    ['Ekadashi means "eleventh". Krishna Ekadashi is a fasting day just like Shukla Ekadashi, so there are two each lunar month.', 'Many people avoid rice and grains, and those who fast break it the next morning on Dwadashi.'],
    ['एकादशी भनेको एघारौं हो। शुक्ल एकादशी जस्तै कृष्ण एकादशी पनि व्रतको दिन हो, त्यसैले हरेक चान्द्र महिनामा दुई एकादशी हुन्छन्।', 'धेरैले चामल र अन्न खाँदैनन्, र व्रत बस्नेहरू भोलिपल्ट द्वादशीको बिहान व्रत तोड्छन्।'],
    f('also', 'Ekadashi fast', 'एकादशी व्रत'),
  ),
  tithi(false,
    t('The twelfth day of the dark half, when the Ekadashi fast is broken.', 'अँध्यारो पक्षको बाह्रौं दिन, एकादशीको व्रत तोडिने।'),
    ['Dwadashi means "twelfth". Those who fasted on Ekadashi break the fast this morning with parana.', WANE.en],
    ['द्वादशी भनेको बाह्रौं हो। एकादशीमा व्रत बसेकाहरूले यो बिहान पारण गर्छन्।', WANE.ne],
  ),
  tithi(false,
    t('The thirteenth day of the dark half, with evening Pradosh worship of Shiva.', 'अँध्यारो पक्षको तेह्रौं दिन, साँझ प्रदोषमा शिव पूजा।'),
    ['Trayodashi means "thirteenth". Its twilight, Pradosh, is a time many devotees set aside for Shiva.', 'In Kartik this dark-half Trayodashi often lines up with Kag Tihar, the first day of Tihar.'],
    ['त्रयोदशी भनेको तेह्रौं हो। यसको साँझ, प्रदोष, धेरै भक्त शिवको पूजामा बिताउँछन्।', 'कार्तिकमा यो कृष्ण त्रयोदशी प्रायः तिहारको पहिलो दिन काग तिहारसँग पर्छ।'],
  ),
  tithi(false,
    t('The fourteenth day of the dark half, Shivaratri, the night of Shiva.', 'अँध्यारो पक्षको चौधौं दिन, शिवरात्रि।'),
    ['Chaturdashi means "fourteenth". Each Krishna Chaturdashi is a monthly Shivaratri, and some devotees fast or keep a night vigil.', 'The greatest of these, Maha Shivaratri, comes in Falgun. In Kartik, this day often coincides with Kukur Tihar.'],
    ['चतुर्दशी भनेको चौधौं हो। हरेक कृष्ण चतुर्दशी मासिक शिवरात्रि हो, र कतिपय भक्त व्रत वा रात्रि जागरण गर्छन्।', 'तीमध्ये सबैभन्दा ठूलो महाशिवरात्रि फाल्गुनमा पर्छ। कार्तिकमा यो दिन प्रायः कुकुर तिहारसँग पर्छ।'],
  ),
  tithi(false,
    t('Aunsi, the new moon, the last day of the dark half.', 'औंसी, जून नदेखिने रात, कृष्ण पक्षको अन्तिम दिन।'),
    ['On Aunsi the moon sits beside the sun and cannot be seen. It is a common day to remember ancestors, with shraddha and offerings.', 'Kushe Aunsi (Father’s Day), Laxmi Puja and Ghode Jatra all fall on an Aunsi. The next day starts a new bright half and, in the amanta count, a new lunar month.'],
    ['औंसीमा चन्द्रमा सूर्यको छेउमा हुन्छ र देखिँदैन। यो पितृलाई सम्झने, श्राद्ध र तर्पण गर्ने सामान्य दिन हो।', 'कुशे औंसी (बुबाको मुख हेर्ने दिन), लक्ष्मी पूजा र घोडेजात्रा सबै औंसीमा पर्छन्। भोलिपल्टबाट नयाँ शुक्ल पक्ष र अमान्त गणनामा नयाँ चान्द्र महिना सुरु हुन्छ।'],
    f('also', 'Amavasya', 'अमावस्या'),
  ),
]

/** Panchang terms. */
export const TERMS: Record<string, Explainer> = {
  'tithi': x(
    t('A lunar day: the time the moon takes to move 12 degrees ahead of the sun.', 'चान्द्र दिन: चन्द्रमा सूर्यभन्दा १२ डिग्री अगाडि सर्न लाग्ने समय।'),
    [
      'Each month the moon laps the sun once, 360 degrees. Split that into 30 equal steps of 12 degrees and each step is a tithi.',
      'Because the moon’s speed changes, a tithi lasts roughly 20 to 27 hours, so it rarely lines up with a calendar day. Festivals and fasts follow the tithi.',
    ],
    [
      'चन्द्रमाले हरेक महिना सूर्यलाई एक फन्को, ३६० डिग्री, उछिन्छ। त्यो फन्कोलाई १२ डिग्रीका ३० बराबर भागमा बाँड्दा हरेक भाग एक तिथि हुन्छ।',
      'चन्द्रमाको गति घटबढ हुने भएकाले एउटा तिथि करिब २० देखि २७ घण्टासम्म लामो हुन्छ, र प्रायः क्यालेन्डरको दिनसँग मेल खाँदैन। चाडपर्व र व्रत तिथि अनुसार चल्छन्।',
    ],
  ),
  'paksha': x(
    t('A fortnight: each lunar month has a bright half and a dark half.', 'पक्ष: हरेक चान्द्र महिनाको उज्यालो र अँध्यारो गरी दुई भाग।'),
    [
      'A lunar month has 30 tithis split into two pakshas of 15. Shukla paksha runs from new moon to full moon, and Krishna paksha from full moon back to new moon.',
      'Tithi names repeat in each half, so a patro always says which paksha it means, as in Shukla Ekadashi or Krishna Ekadashi.',
    ],
    [
      'चान्द्र महिनामा ३० तिथि हुन्छन्, जसलाई १५/१५ तिथिका दुई पक्षमा बाँडिन्छ। औंसीदेखि पूर्णिमासम्म शुक्ल पक्ष र पूर्णिमादेखि औंसीसम्म कृष्ण पक्ष।',
      'दुवै पक्षमा तिथिका नाम दोहोरिन्छन्, त्यसैले पात्रोले शुक्ल एकादशी वा कृष्ण एकादशी भनेर पक्ष पनि लेख्छ।',
    ],
  ),
  'shukla': x(
    t('Shukla paksha: the bright half, when the moon grows from new to full.', 'शुक्ल पक्ष: औंसीदेखि पूर्णिमासम्म जून बढ्दै जाने उज्यालो पक्ष।'),
    [
      'Shukla means "bright". It starts the day after Aunsi and ends with Purnima, the full moon.',
      'Many of the biggest festivals, including Dashain, Teej and Chhath, fall in the bright half.',
    ],
    [
      'शुक्ल भनेको उज्यालो हो। यो औंसीको भोलिपल्टबाट सुरु भएर पूर्णिमामा सकिन्छ।',
      'दशैं, तीज, छठ लगायत धेरै ठूला पर्व शुक्ल पक्षमा पर्छन्।',
    ],
  ),
  'krishna': x(
    t('Krishna paksha: the dark half, when the moon shrinks from full to new.', 'कृष्ण पक्ष: पूर्णिमादेखि औंसीसम्म जून घट्दै जाने अँध्यारो पक्ष।'),
    [
      'Krishna here means "dark", not the god. It starts the day after Purnima and ends with Aunsi, the new moon.',
      'Shivaratri, Janmashtami and Laxmi Puja are dark-half observances, and Aunsi is a common day to remember ancestors.',
    ],
    [
      'यहाँ कृष्णको अर्थ अँध्यारो हो, भगवान् कृष्ण होइन। यो पूर्णिमाको भोलिपल्टबाट सुरु भएर औंसीमा सकिन्छ।',
      'शिवरात्रि, जन्माष्टमी र लक्ष्मी पूजा कृष्ण पक्षमा पर्छन्, र औंसी पितृ सम्झने सामान्य दिन हो।',
    ],
  ),
  'lunar-month': x(
    t('A month by the moon, from one new moon to the next, about 29.5 days.', 'चन्द्रमाअनुसारको महिना, एक औंसीदेखि अर्को औंसीसम्म, करिब २९.५ दिन।'),
    [
      'Festivals follow lunar months such as Chaitra, Ashwin and Kartik, not the solar BS months on the wall calendar. That is why Dashain moves between Asoj and Kartik.',
      'In the amanta system a month ends at the new moon. For the dark half, Nepali patros use the purnimanta name, which ends at the full moon, so dark-half days carry the next month’s name.',
    ],
    [
      'चाडपर्व भित्तेपात्रोका सौर्य महिना होइन, चैत्र, आश्विन, कार्तिक जस्ता चान्द्र महिना अनुसार चल्छन्। त्यसैले दशैं कहिले असोज र कहिले कात्तिकमा पर्छ।',
      'अमान्त प्रणालीमा महिना औंसीमा सकिन्छ। कृष्ण पक्षका लागि नेपाली पात्रोले पूर्णिमान्त नाम प्रयोग गर्छ, जसमा महिना पूर्णिमामा सकिन्छ, त्यसैले कृष्ण पक्षका दिनमा अर्को महिनाको नाम आउँछ।',
    ],
  ),
  'adhik-maas': x(
    t('An extra lunar month added about every three years to stay in step with the sun.', 'सूर्यसँग तालमेल मिलाउन करिब तीन वर्षमा थपिने अतिरिक्त चान्द्र महिना।'),
    [
      'Twelve lunar months are about 11 days shorter than a solar year. To catch up, a month in which the sun does not enter a new sign gets repeated, and the first one is called adhik, or extra.',
      'Many families avoid weddings and other big ceremonies in an adhik maas, also called mal maas or Purushottam maas, and some use it for prayer and charity.',
    ],
    [
      'बाह्र चान्द्र महिना एक सौर्य वर्षभन्दा करिब ११ दिन छोटा हुन्छन्। त्यो फरक मिलाउन सूर्य नयाँ राशिमा नपसेको महिना दोहोरिन्छ, र पहिलोलाई अधिक मास भनिन्छ।',
      'अधिक मासलाई मलमास वा पुरुषोत्तम मास पनि भनिन्छ। धेरै परिवार यस बेला विवाह जस्ता ठूला काम गर्दैनन्, र कोही पूजापाठ र दानमा बिताउँछन्।',
    ],
  ),
  'sankranti': x(
    t('The day the sun moves into a new zodiac sign, starting a new solar month.', 'सूर्य नयाँ राशिमा प्रवेश गर्ने दिन, जसबाट नयाँ सौर्य महिना सुरु हुन्छ।'),
    [
      'The sun passes through twelve signs in a year, and each move is a sankranti. Bikram Sambat months begin at these moves, which is why they vary from 29 to 32 days.',
      'Some are festivals in their own right: Maghe Sankranti on Magh 1, Saune Sankranti on Shrawan 1, and Baisakh 1, the New Year.',
    ],
    [
      'सूर्य वर्षमा बाह्र राशि पार गर्छ, र हरेक राशि परिवर्तन एउटा संक्रान्ति हो। विक्रम संवत्‌का महिना यहीबाट सुरु हुन्छन्, त्यसैले तिनमा २९ देखि ३२ दिन हुन्छन्।',
      'कतिपय संक्रान्ति आफैंमा पर्व हुन्: माघ १ को माघे संक्रान्ति, साउन १ को साउने संक्रान्ति, र वैशाख १ को नयाँ वर्ष।',
    ],
  ),
  'purnima': x(
    t('The full moon, the last tithi of the bright half.', 'पूर्णिमा: पूरा जून, शुक्ल पक्षको अन्तिम तिथि।'),
    [
      'On Purnima the moon is opposite the sun and fully lit. It is a sacred day for many Hindus and Buddhists.',
      'Each full moon has its own name and festival in many communities: Buddha Jayanti in Baisakh, Janai Purnima in Shrawan, Yomari Punhi in Mangsir and Holi in Falgun.',
    ],
    [
      'पूर्णिमामा चन्द्रमा सूर्यको ठीक उल्टो दिशामा हुन्छ र पूरै उज्यालो देखिन्छ। धेरै हिन्दू र बौद्धका लागि यो पवित्र दिन हो।',
      'धेरै समुदायमा हरेक पूर्णिमाको आफ्नै नाम र पर्व हुन्छ: वैशाखमा बुद्ध जयन्ती, श्रावणमा जनै पूर्णिमा, मंसिरमा योमरी पुन्ही र फाल्गुनमा होली।',
    ],
  ),
  'aunsi': x(
    t('The new moon, the last tithi of the dark half.', 'औंसी: जून नदेखिने, कृष्ण पक्षको अन्तिम तिथि।'),
    [
      'On Aunsi (Amavasya) the moon is beside the sun and hidden. It closes the lunar month in the amanta count.',
      'Families often remember ancestors on Aunsi. Kushe Aunsi, Laxmi Puja and Ghode Jatra fall on one.',
    ],
    [
      'औंसी (अमावस्या) मा चन्द्रमा सूर्यको छेउमा लुकेको हुन्छ। अमान्त गणनामा चान्द्र महिना यहीँ सकिन्छ।',
      'परिवारहरू प्रायः औंसीमा पितृ सम्झन्छन्। कुशे औंसी, लक्ष्मी पूजा र घोडेजात्रा औंसीमै पर्छन्।',
    ],
  ),
  'ekadashi': x(
    t('The eleventh tithi of each half, a fasting day for Vishnu.', 'हरेक पक्षको एघारौं तिथि, विष्णुको व्रत बस्ने दिन।'),
    [
      'There are two Ekadashis every lunar month, one in each paksha, about 24 in a year. Devout Hindus fast in honour of Vishnu, most often by skipping rice and grains.',
      'The fast is broken the next morning, on Dwadashi. Each Ekadashi has its own name, such as Harishayani, Haribodhini and Papankusha.',
    ],
    [
      'हरेक चान्द्र महिनामा दुई एकादशी हुन्छन्, हरेक पक्षमा एक, वर्षमा करिब २४। धार्मिक हिन्दूहरू विष्णुको नाममा व्रत बस्छन्, प्रायः चामल र अन्न नखाएर।',
      'व्रत भोलिपल्ट द्वादशीको बिहान तोडिन्छ। हरिशयनी, हरिबोधिनी, पापाङ्कुशा जस्ता हरेक एकादशीको आफ्नै नाम छ।',
    ],
  ),
  'vriddhi': x(
    t('A tithi that is current at two sunrises in a row, so two days share it.', 'लगातार दुई सूर्योदयमा रहने तिथि, जसले गर्दा दुई दिनको तिथि एउटै हुन्छ।'),
    [
      'A tithi can last longer than a day. When it starts just before one sunrise and ends just after the next, both days carry the same tithi. This is a vriddhi, or increased, tithi.',
      'The patro shows the same tithi twice. For festivals, the first of the two days is usually used.',
    ],
    [
      'तिथि एक दिनभन्दा लामो हुन सक्छ। कुनै तिथि एउटा सूर्योदयअघि सुरु भई अर्को सूर्योदयपछि सकिए दुवै दिनको तिथि एउटै हुन्छ। यसलाई वृद्धि तिथि भनिन्छ।',
      'पात्रोमा एउटै तिथि दुई पटक देखिन्छ। चाडपर्वका लागि प्रायः पहिलो दिन लिइन्छ।',
    ],
  ),
  'kshaya': x(
    t('A tithi that begins and ends between two sunrises, so no day is named for it.', 'दुई सूर्योदयबीचमै सुरु भएर सकिने तिथि, जसको नाममा कुनै दिन पर्दैन।'),
    [
      'Some tithis are shorter than a day. If one starts after a sunrise and ends before the next, it is never current at sunrise, and the patro skips it. This is a kshaya, or lost, tithi.',
      'A festival set on a skipped tithi moves to the next day.',
    ],
    [
      'कतिपय तिथि एक दिनभन्दा छोटा हुन्छन्। कुनै तिथि सूर्योदयपछि सुरु भई अर्को सूर्योदयअघि नै सकियो भने कुनै पनि सूर्योदयमा पर्दैन, र पात्रोमा छुट्छ। यसलाई क्षय तिथि भनिन्छ।',
      'छुटेको तिथिमा पर्ने चाड भोलिपल्ट मनाइन्छ।',
    ],
  ),
  'sunrise-rule': x(
    t('A day takes the name of the tithi current at sunrise.', 'सूर्योदयको बेलाको तिथि नै त्यो दिनको तिथि हुन्छ।'),
    [
      'A tithi can change at any hour, so the patro needs one rule per day. Traditionally the tithi at sunrise, the udaya tithi, names the whole day even if it ends a few hours later.',
      'Some evening observances look at the tithi at sunset instead, such as Laxmi Puja, Chhath and Maha Shivaratri. Purnima uses Kathmandu sunrise and sunset.',
    ],
    [
      'तिथि जुनसुकै बेला फेरिन सक्छ, त्यसैले पात्रोलाई दिनको एउटा नियम चाहिन्छ। परम्परा अनुसार सूर्योदयको तिथि, उदया तिथि, नै पूरै दिनको तिथि मानिन्छ, केही घण्टामै सकिए पनि।',
      'लक्ष्मी पूजा, छठ र महाशिवरात्रि जस्ता साँझका पूजामा भने सूर्यास्तको तिथि हेरिन्छ। यो एपले काठमाडौंको सूर्योदय र सूर्यास्त प्रयोग गर्छ।',
    ],
  ),
  'bs': x(
    t('Bikram Sambat, Nepal’s official calendar, about 56 years and 8 months ahead of AD.', 'विक्रम संवत्, नेपालको आधिकारिक पात्रो, इस्वी संवत्‌भन्दा करिब ५६ वर्ष ८ महिना अगाडि।'),
    [
      'Bikram Sambat is a solar calendar named after the legendary King Vikramaditya. The year starts in mid April, on Baisakh 1.',
      'Its months follow the sun’s movement through the zodiac, so they run 29 to 32 days and their lengths change from year to year. They are set each year from astronomical calculation rather than a fixed rule.',
    ],
    [
      'विक्रम संवत् दन्त्यकथाका राजा विक्रमादित्यको नाममा रहेको सौर्य पात्रो हो। वर्ष अप्रिलको मध्यतिर, वैशाख १ बाट सुरु हुन्छ।',
      'यसका महिना सूर्यको राशि परिवर्तन अनुसार चल्छन्, त्यसैले २९ देखि ३२ दिनका हुन्छन् र वर्षैपिच्छे फरक पर्छन्। महिनाको लम्बाइ निश्चित नियमले होइन, खगोलीय गणनाबाट हरेक वर्ष तय हुन्छ।',
    ],
  ),
  'nepal-sambat': x(
    t('Nepal Sambat, the lunar era of the Newar community, which began in 879 AD.', 'नेवार समुदायको चान्द्र संवत्, नेपाल संवत्, जुन इस्वी ८७९ मा सुरु भयो।'),
    [
      'Nepal Sambat is a lunar calendar that began in 879 AD. Tradition credits Sankhadhar Sakhwa, a merchant of Kathmandu, who is said to have paid off the people’s debts to start the new era.',
      'Its New Year falls on Kartik Shukla Pratipada, the day of Mha Puja during Tihar, and is celebrated with rallies and cultural programmes, especially by the Newar community.',
    ],
    [
      'नेपाल संवत् इस्वी ८७९ मा सुरु भएको चान्द्र पात्रो हो। परम्परा अनुसार काठमाडौंका व्यापारी शंखधर साख्वाले जनताको ऋण तिरिदिएर यो संवत् चलाएका थिए।',
      'यसको नयाँ वर्ष तिहारको म्हपूजाको दिन, कार्तिक शुक्ल प्रतिपदामा पर्छ, र विशेषगरी नेवार समुदायले र्‍याली र सांस्कृतिक कार्यक्रमसहित मनाउँछ।',
    ],
  ),
}

/** "Yogini Ekadashi Vrata (Smarta)" explains as Yogini Ekadashi, with a line on its tradition first. */
export function festivalExplainer(en: string): Explainer | undefined {
  const own = FESTIVALS[festivalKey(en)]
  if (own !== undefined) return own
  const m = /^(.*) \((Smarta|Vaishnava|Hills|Terai)\)$/.exec(en)
  const base = m === null ? undefined : FESTIVALS[festivalKey(m[1]!)]
  if (base === undefined) return undefined
  const note = TRADITION[m![2]!]
  return note === undefined ? base : { ...base, body: { en: [note.en, ...base.body.en], ne: [note.ne, ...base.body.ne] } }
}

export function pick(text: { en: string; ne: string }, lang: Lang): string {
  return text[lang]
}
