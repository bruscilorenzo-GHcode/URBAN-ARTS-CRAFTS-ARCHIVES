/** Sidecar translations for the Varchi_Beirut pilot dossier.
 *
 *  The original Italian text stays the authoritative field; English and
 *  Arabic are stored separately (`translations.en` / `translations.ar`) and
 *  matched deterministically to the parsed cards by index, title and an exact
 *  snippet of the Italian text. Other documents simply have no sidecar. */

import { normalizeText } from '../postproduction/normalize.js'
import type { StoryTranslations } from '../story.js'

interface PilotTranslationEntry extends StoryTranslations {
  title: string
  sample: string
}

const PILOT_TRANSLATIONS: Record<number, PilotTranslationEntry> = {
  1: {
    title: 'L’uovo e la recinzione',
    sample: 'A Hamra ho preso un minivan',
    en: `1. The Egg and the Fence
Beirut, next to Martyrs' Square, downtown. Friday 6 November, 10.31.

In Hamra I took one of those shared minivans and told the driver I was going to Sahat al-Burj. He didn't understand, he looked at me strangely. I still heard it called that way in the early 2000s. So I said Sahat al-Shuhada, Martyrs' Square, and he took me there.

I got off under the bridge and in front of me was The Egg, the egg, the old cinema. Someone had written on it that despite the revolution people are still being killed. The netting is torn and the sheet metal bent, and it occurred to me that right nearby there used to be an informal passage, over a sidewalk, where scooters and cars cut across toward the Bechara al-Khoury boulevard. I don't know if it is still there.

Why this point: a place that changes name depending on who crosses it, and a passage that exists only for those who know it.

Links: 2, 3, 5, 6`,
    ar: `١. البيضة والسياج
بيروت، بجوار ساحة الشهداء، وسط المدينة. الجمعة ٦ تشرين الثاني/نوفمبر، الساعة ١٠:٣١.

في الحمرا أخذت فاناً عمومياً وقلت للسائق إني ذاهب إلى ساحة البرج. لم يفهم، ونظر إليّ باستغراب. ما زلت أسمعها تُسمى كذلك في أوائل الألفينيات. فقلت ساحة الشهداء، فأوصلني إلى هناك.

نزلت تحت الجسر وكان أمامي «البيضة»، السينما القديمة. كتب أحدهم عليها أنه رغم الثورة يُقتل الناس. الشبك ممزّق والصفائح المعدنية مطوية، وخطر لي أن قريباً من هنا كان هناك ممر غير رسمي، فوق رصيف، تختصره الدراجات والسيارات نحو جادة بشارة الخوري. لا أعرف إن كان ما زال موجوداً.

لماذا هذه النقطة: مكان يتغير اسمه بحسب من يعبره، وممر لا وجود له إلا عند من يعرفه.

روابط: ٢، ٣، ٥، ٦`,
  },
  2: {
    title: 'Il vicolo sbarrato',
    sample: 'Da Gemmayzeh sono salito verso uno zarub',
    en: `2. The Barred Alley
Beirut, the slope behind Gemmayzeh, toward the Sursock area. Friday 6 November, 11.16.

From Gemmayzeh I climbed toward a zarub, an alley that few knew and that led to a house right behind the main road. Once, after heavy rain, a house collapsed there.

Now at one of the entrances there is a gate, with the word "private" on it. A sign in Arabic says that photographing is forbidden and that the residents' peace must not be disturbed. There are cameras. To me it felt like a piece of everyone's street that someone had taken, without it being clear by what rule.

Why this point: the opposite of photo 1. Here the opening existed and they closed it.

Links: 1, 4, 6, 9`,
    ar: `٢. الزقاق المسدود
بيروت، الطلعة خلف الجميزة، باتجاه منطقة سرسق. الجمعة ٦ تشرين الثاني/نوفمبر، الساعة ١١:١٦.

من الجميزة صعدت نحو زقاق لم يكن يعرفه إلا قليلون وكان يؤدي إلى بيت خلف الشارع الرئيسي مباشرة. ذات مرة، بعد أمطار غزيرة، انهار بيت هناك.

الآن عند أحد المداخل بوابة مكتوب عليها «خاص». لافتة بالعربية تقول إن التصوير ممنوع وإنه لا يجوز الإخلال براحة السكان. وهناك كاميرات. بدا لي أنه جزء من شارع العامة استولى عليه أحدهم، من دون أن يُفهم على أي قاعدة.

لماذا هذه النقطة: عكس الصورة ١. هنا كان الممر موجوداً وقد أغلقوه.

روابط: ١، ٤، ٦، ٩`,
  },
  3: {
    title: 'Le due donne',
    sample: 'Una è musulmana e l’altra è cristiana',
    en: `3. The Two Women
Beirut, garden of the Nicolas Sursock Museum, Achrafieh. Friday 6 November, 12.28.

One is Muslim and the other Christian, and they stretch their hands toward each other. As far as I know the statue is by Youssef Howayek and used to be in Martyrs' Square, then they removed it. I am still checking whether this is the original.

Today it stands in the museum garden, on the hill, in front of the little tables. The caption is all faded and nothing can be read.

Why this point: a symbol conceived for everyone's square and ended up behind a gate, in a specific neighbourhood. It is a way of talking about the Lebanese mosaic without naming it.

Links: 1, 8`,
    ar: `٣. المرأتان
بيروت، حديقة متحف نيقولا سرسق، الأشرفية. الجمعة ٦ تشرين الثاني/نوفمبر، الساعة ١٢:٢٨.

إحداهما مسلمة والأخرى مسيحية، وتمدّان أيديهما إحداهما نحو الأخرى. حسب ما أعرف فالتمثال من عمل يوسف حويك وكان في ساحة الشهداء ثم أزالوه. ما زلت أتحقق إن كان هذا هو الأصل.

اليوم هو في حديقة المتحف، على التلة، أمام الطاولات. اللوحة كلها باهتة ولا يُقرأ شيء.

لماذا هذه النقطة: رمز صُمم لساحة الجميع وانتهى خلف بوابة، في حي محدد. إنه طريقة للحديث عن الفسيفساء اللبنانية من دون تسميتها.

روابط: ١، ٨`,
  },
  4: {
    title: 'Il vicolo dei ladri',
    sample: 'Riscendendo ho ritrovato il passaggio interno',
    en: `4. The Thieves' Alley
Beirut, Gemmayzeh, zarub al-haramiyya. Friday 6 November, 13.00.

Coming back down I found again the inner passage I used when I lived around here. You enter through a doorway, cross a hall with cement tiles and come out the other side.

I also found again the greengrocer who gave me internet. It is worth pausing on this: the greengrocer who gives you internet. That is how in Beirut the formal and the informal trade places, without anyone noticing.

Why this point: the opening as habit, a private hall that for those who live there is a street.

Links: 2, 6, 10`,
    ar: `٤. زقاق اللصوص
بيروت، الجميزة، زقاق الحرامية. الجمعة ٦ تشرين الثاني/نوفمبر، الساعة ١٣:٠٠.

أثناء النزول وجدت من جديد الممر الداخلي الذي كنت أسلكه حين كنت أسكن في هذه النواحي. تدخل من بوابة، تعبر دهليزاً ببلاط الإسمنت، وتخرج من الجهة الأخرى.

وجدت أيضاً بائع الخضار الذي كان يعطيني الإنترنت. يستحق الأمر التوقف عند هذا: بائع الخضار الذي يعطيك الإنترنت. هكذا في بيروت يتبادل الرسمي وغير الرسمي مكانيهما، من دون أن ينتبه أحد.

لماذا هذه النقطة: الممر كعادة، دهليز خاص هو شارع لمن يسكن هناك.

روابط: ٢، ٦، ١٠`,
  },
  5: {
    title: 'Il Commodore',
    sample: 'Alle otto di mattina davanti all’ingresso',
    en: `5. The Commodore
Beirut, Hamra. Saturday 7 November, 8.03.

At eight in the morning in front of the entrance there are a scooter and a few chairs. The doors are covered with wooden planks. Apart from a few big hotels, the others around here are half empty or have closed.

That same evening a friend who lives in Ras Beirut explained to me that those who have a shop or a business, if they can, do not close it. They put it in "parking mode", like a car when the road is blocked: you do not sell it, you park it and wait to be able to use it again, when and if that happens. About the Commodore I cannot say which of the two cases we are in.

Why this point: a door that is not open and perhaps is not even closed.

Links: 1, 10`,
    ar: `٥. الكومودور
بيروت، الحمرا. السبت ٧ تشرين الثاني/نوفمبر، الساعة ٨:٠٣.

في الثامنة صباحاً أمام المدخل دراجة نارية وبعض الكراسي. الأبواب مغطاة بألواح خشبية. باستثناء بعض الفنادق الكبيرة، فإن البقية هنا شبه فارغة أو أغلقت.

في مساء اليوم نفسه شرح لي صديق يسكن في رأس بيروت أن من يملك محلاً أو نشاطاً، إن استطاع، لا يغلقه. يضعه في «وضع الانتظار»، مثل سيارة حين يُسدّ الطريق: لا تبيعه، بل توقفه وتنتظر أن تستطيع استخدامه مجدداً، متى شاء ذلك وإن شاء. عن الكومودور لا أستطيع أن أقول في أي الحالتين نحن.

لماذا هذه النقطة: باب ليس مفتوحاً وربما ليس مغلقاً أيضاً.

روابط: ١، ١٠`,
  },
  6: {
    title: 'Il passaggetto',
    sample: 'A Beirut ho vissuto più di vent’anni',
    en: `6. The Little Passage
Beirut, Ras Beirut, going down toward the sea. Monday 9 November, 14.05.

I lived in Beirut for more than twenty years and I discovered these steps only now. They are between two buildings, with painted low walls, red flowers and a big ficus that covers almost everything. At the bottom you can see the sea.

A few minutes later, further down, I found a long line of stationary SUVs that blocked a street and even the bend. No one was honking. They were waiting for their children outside school.

Why this point: the open passage, the one nobody closed and nobody points out to you.

Links: 1, 2, 4, 7`,
    ar: `٦. الممر الصغير
بيروت، رأس بيروت، نازلاً نحو البحر. الاثنين ٩ تشرين الثاني/نوفمبر، الساعة ١٤:٠٥.

عشت في بيروت أكثر من عشرين سنة واكتشفت هذا الدرج الآن فقط. يقع بين بناءين، بجدرانهما المنخفضة المطلية، وزهور حمراء وتينة كبيرة تكاد تغطي كل شيء. في الأسفل يُرى البحر.

بعد دقائق قليلة، أبعد قليلاً نحو الأسفل، وجدت صفاً طويلاً من سيارات الـSUV الواقفة التي سدّت شارعاً وحتى المنحنى. لم يكن أحد يزمّر. كانوا ينتظرون أولادهم عند خروجهم من المدرسة.

لماذا هذه النقطة: الممر المفتوح، ذاك الذي لم يغلقه أحد ولا يدلك عليه أحد.

روابط: ١، ٢، ٤، ٧`,
  },
  7: {
    title: 'Le onde e il drone',
    sample: 'C’è vento, il fatteh con i ceci',
    en: `7. The Waves and the Drone
Beirut, Manara, by the sea. Monday 9 November, 15.10.

It is windy, the fatteh with chickpeas is on the table, and people smoke narghile at the tables. Then the waves begin to spill over the low wall and we all go back inside, while the waiters clean quickly because everything is getting wet.

Above us there was a drone. The corniche is the place where in Beirut defences come down, where all sorts of people meet and feel safe, as if there were an unwritten rule. And the drone is there, above the rule.

Why this point: the boundary here is not on the ground. It passes over the head of those who are eating.

Links: 6, 8, 9`,
    ar: `٧. الأمواج والطائرة المسيّرة
بيروت، المنارة، على البحر. الاثنين ٩ تشرين الثاني/نوفمبر، الساعة ١٥:١٠.

هناك ريح، والفتة بالحمّص على الطاولة، وعلى الطاولات تُشرب الأرجيلة. ثم تبدأ الأمواج بتجاوز الجدار المنخفض فنعود جميعاً إلى الداخل، بينما ينظّف النُدُل بسرعة لأن كل شيء يبتل.

فوقنا كانت طائرة مسيّرة. الكورنيش هو المكان الذي تُخفَض فيه الدفاعات في بيروت، حيث يلتقي الجميع تقريباً ويشعرون بالأمان، كأن هناك قاعدة غير مكتوبة. والطائرة المسيّرة هناك، فوق القاعدة.

لماذا هذه النقطة: الحد هنا ليس على الأرض. إنه يمر فوق رأس من يأكل.

روابط: ٦، ٨، ٩`,
  },
  8: {
    title: 'Nasser con un occhio bucato',
    sample: 'Il palazzo è stato occupato a lungo',
    en: `8. Nasser with a Pierced Eye
Beirut, Ain el-Mreisseh, close to the corniche. Monday 9 November, 16.15.

The building was occupied for a long time by the Syrian army, until 2005. Now it is empty, and on the fence a poster of Gamal Abdel Nasser remains hanging, pierced through one eye and the mouth. At the bottom is the signature of the Arab Socialist Union, a Nasserist organisation. Behind you can see a minaret.

Shortly before, on the corniche, I had photographed the obelisk dedicated to him as well.

Why this point: within a few metres come together a neighbourhood party, the army of a neighbouring country and an Egyptian president. Beirut can be understood well like this, from a single point where the local, national and regional scales intersect.

Links: 3, 7, 9`,
    ar: `٨. ناصر بعين مثقوبة
بيروت، عين المريسة، بمحاذاة الكورنيش. الاثنين ٩ تشرين الثاني/نوفمبر، الساعة ١٦:١٥.

احتّل الجيش السوري المبنى طويلاً حتى عام ٢٠٠٥. الآن هو فارغ، وعلى الشبك بقي معلقاً ملصق لجمال عبد الناصر، مثقوب في عين وفي الفم. في الأسفل توقيع الاتحاد الاشتراكي العربي، منظمة ناصرية. وفي الخلف يُرى مئذنة.

قبل قليل، على الكورنيش، كنت قد صوّرت المسلة المكرسة له أيضاً.

لماذا هذه النقطة: في أمتار قليلة تجتمع حزب الحي، وجيش بلد مجاور، ورئيس مصري. بيروت تُفهم جيداً هكذا، من نقطة واحدة تتقاطع فيها المقاييس المحلية والوطنية والإقليمية.

روابط: ٣، ٧، ٩`,
  },
  9: {
    title: 'Il golf',
    sample: 'Da una parte c’è Ouzaʿi',
    en: `9. The Golf Course
Beirut, Golf Club of Lebanon, between Ouza'i and the airport road. Saturday 14 November, 9.46.

On one side there is Ouza'i, where mostly families from Baalbek and the south live. On the other there is the airport road. In between there is a golf course.

Those who work there told me that the area around it has been bombed several times, inside never. The water is too salty and the grass grows badly, and there used to be many more trees. Entry costs 30 on weekdays and 50 at weekends. Once it was full of ambassadors, now every so often one comes.

Why this point: a threshold you pay for, and which apparently can also be seen from above.

Links: 2, 7, 8`,
    ar: `٩. الغولف
بيروت، نادي الغولف اللبناني، بين الأوزاعي وطريق المطار. السبت ١٤ تشرين الثاني/نوفمبر، الساعة ٩:٤٦.

من جهة هناك الأوزاعي، حيث تسكن غالباً عائلات جاءت من بعلبك ومن الجنوب. ومن الجهة الأخرى طريق المطار. وفي الوسط ملعب غولف.

من يعملون هناك أخبروني أن المنطقة حوله تعرضت للقصف مرات كثيرة، أما داخله فأبداً. الماء مالح جداً والعشب ينمو بشكل سيئ، وكانت الأشجار فيه أكثر بكثير. الدخول يكلف ٣٠ خلال الأسبوع و٥٠ في نهاية الأسبوع. في وقت ما كان مليئاً بالسفراء، والآن يأتي أحدهم من حين لآخر.

لماذا هذه النقطة: عتبة تُدفع، ويبدو أنها تُرى من الأعلى أيضاً.

روابط: ٢، ٧، ٨`,
  },
  10: {
    title: 'La biblioteca a mezza luce',
    sample: 'La sala è bellissima e non c’è nessuno',
    en: `10. The Library at Half Light
Beirut, National Library, Sanayeh. Saturday 14 November, 15.54.

The hall is beautiful and there is no one. An employee tells me that yes, it is all very beautiful, but electricity is missing and they work at half capacity, from 8.30 to 14.30. Books can be consulted, but the automatic machines do not always start. They carry on with a private generator. The solar panels are there, and the batteries already need replacing.

Many shelves are empty: they removed the books for fear someone might take them away.

Why this point: the memory of the country is open to the public, but only as long as there is electricity.

Links: 4, 5`,
    ar: `١٠. المكتبة في نصف الضوء
بيروت، المكتبة الوطنية، الصنائع. السبت ١٤ تشرين الثاني/نوفمبر، الساعة ١٥:٥٤.

القاعة جميلة جداً ولا أحد فيها. يقول لي موظف إن كل شيء جميل نعم، لكن الكهرباء غائبة والعمل بنصف الطاقة، من ٨:٣٠ إلى ١٤:٣٠. يمكن الاطلاع على الكتب، لكن الآلات الأوتوماتيكية لا تعمل دائماً. يمضون بمولدة خاصة. الألواح الشمسية موجودة، والبطاريات تحتاج إلى التبديل أصلاً.

كثير من الرفوف فارغة: أزالوا الكتب خوفاً من أن يأخذها أحد.

لماذا هذه النقطة: ذاكرة البلد مفتوحة للعموم، لكن فقط ما دامت هناك كهرباء.

روابط: ٤، ٥`,
  },
}

/** Curated themes and short place labels for the Varchi_Beirut pilot
 *  (closed project curated by Lorenzo Trombetta). Suggested at import time and
 *  editable by the narrator; stored on the published records. */
export const PILOT_STORY_THEMES: Record<number, string[]> = {
  1: ['varco_aperto_chiuso_informale'],
  2: ['varco_chi_ha_abitato', 'varco_aperto_chiuso_informale'],
  3: ['scala_scheda'],
  4: ['varco_chi_ha_abitato', 'varco_aperto_chiuso_informale'],
  5: ['parking_mode'],
  6: ['varco_aperto_chiuso_informale', 'varco_chi_ha_abitato'],
  7: ['confine_sopra_testa'],
  8: ['scala_scheda'],
  9: ['scala_scheda', 'confine_sopra_testa'],
  10: ['scala_scheda', 'parking_mode'],
}

export const PILOT_STORY_AREAS: Record<number, string> = {
  1: 'Piazza dei Martiri',
  2: 'Gemmayzeh / Sursock',
  3: 'Museo Sursock, Achrafieh',
  4: 'Gemmayzeh',
  5: 'Commodore',
  6: 'Ras Beirut',
  7: 'Manara',
  8: 'Ain el-Mreisseh',
  9: 'Golf Club, Ouzaï',
  10: 'Biblioteca Nazionale, Sanayeh',
}

function matchesPilotEntry(draft: { index: number; title: string; text: string }): PilotTranslationEntry | null {
  const entry = PILOT_TRANSLATIONS[draft.index]
  if (!entry) return null
  if (entry.title !== draft.title) return null
  if (!normalizeText(draft.text).includes(entry.sample)) return null
  return entry
}

export function lookupPilotThemes(draft: { index: number; title: string; text: string }): string[] | null {
  if (!matchesPilotEntry(draft)) return null
  const themes = PILOT_STORY_THEMES[draft.index]
  return themes ? [...themes] : null
}

export function lookupPilotArea(draft: { index: number; title: string; text: string }): string | null {
  if (!matchesPilotEntry(draft)) return null
  return PILOT_STORY_AREAS[draft.index] ?? null
}

export function lookupPilotTranslations(
  draft: { index: number; title: string; text: string },
): StoryTranslations | null {
  const entry = PILOT_TRANSLATIONS[draft.index]
  if (!entry) return null
  if (entry.title !== draft.title) return null
  if (!normalizeText(draft.text).includes(entry.sample)) return null
  const translations: StoryTranslations = {}
  if (entry.en) translations.en = entry.en
  if (entry.ar) translations.ar = entry.ar
  return Object.keys(translations).length > 0 ? translations : null
}
