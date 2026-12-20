/** Bilingual (English + Arabic) place labels for the Beirut map and the
 *  story/area labels. Used on the label-free basemap so the map itself is
 *  readable in both languages, including the Varchi dossier places. */

export type MapLang = 'en' | 'ar' | 'both'

export interface BeirutPlace {
  en: string
  ar: string
  lat: number
  lng: number
  rank: 1 | 2
  kind?: 'place' | 'street'
}

export const BEIRUT_PLACES: BeirutPlace[] = [
  { en: "Martyrs' Square", ar: 'ساحة الشهداء', lat: 33.8938, lng: 35.5058, rank: 2 },
  { en: 'Downtown', ar: 'وسط المدينة', lat: 33.8958, lng: 35.5012, rank: 2 },
  { en: 'Gemmayzeh', ar: 'الجميزة', lat: 33.8957, lng: 35.5127, rank: 1 },
  { en: 'Achrafieh', ar: 'الأشرفية', lat: 33.8884, lng: 35.5158, rank: 1 },
  { en: 'Sursock Museum', ar: 'متحف سرسق', lat: 33.8933, lng: 35.5143, rank: 2 },
  { en: 'The Egg', ar: 'البيضة', lat: 33.8948, lng: 35.5067, rank: 2 },
  { en: 'Hamra', ar: 'الحمرا', lat: 33.8962, lng: 35.4822, rank: 1 },
  { en: 'Commodore Hotel', ar: 'فندق كومودور', lat: 33.8959, lng: 35.4830, rank: 2 },
  { en: 'Ras Beirut', ar: 'رأس بيروت', lat: 33.8947, lng: 35.4776, rank: 2 },
  { en: 'Manara', ar: 'المنارة', lat: 33.8992, lng: 35.4744, rank: 1 },
  { en: 'Ain el-Mreisseh', ar: 'عين المريسة', lat: 33.8971, lng: 35.4736, rank: 2 },
  { en: 'Corniche', ar: 'الكورنيش', lat: 33.9003, lng: 35.4721, rank: 2 },
  { en: 'National Library', ar: 'المكتبة الوطنية', lat: 33.8937, lng: 35.4938, rank: 2 },
  { en: 'Sanayeh', ar: 'الصنائع', lat: 33.8947, lng: 35.4945, rank: 2 },
  { en: 'Clemenceau', ar: 'كليمنصو', lat: 33.8925, lng: 35.4880, rank: 2 },
  { en: 'Verdun', ar: 'فردان', lat: 33.8900, lng: 35.4790, rank: 2 },
  { en: 'Raouche', ar: 'الروشة', lat: 33.8890, lng: 35.4710, rank: 2 },
  { en: 'Zokak el-Blat', ar: 'زقاق البلاط', lat: 33.8950, lng: 35.5000, rank: 2 },
  { en: 'Basta', ar: 'البسطة', lat: 33.8915, lng: 35.5035, rank: 2 },
  { en: 'Mar Mikhael', ar: 'مار مخايل', lat: 33.8980, lng: 35.5175, rank: 2 },
  { en: 'Karantina', ar: 'الكرنتينا', lat: 33.9010, lng: 35.5230, rank: 2 },
  { en: 'Tariq el-Jdideh', ar: 'طريق الجديدة', lat: 33.8900, lng: 35.5050, rank: 2 },
  { en: 'Mazraa', ar: 'المزرعة', lat: 33.8830, lng: 35.5020, rank: 2 },
  { en: 'Mousseitbeh', ar: 'المصيطبة', lat: 33.8880, lng: 35.5005, rank: 2 },
  { en: 'Bir Hassan', ar: 'بئر حسن', lat: 33.8510, lng: 35.5020, rank: 2 },
  { en: 'Ouzai', ar: 'الأوزاعي', lat: 33.8455, lng: 35.4760, rank: 2 },
  { en: 'Golf Club of Lebanon', ar: 'نادي الغولف اللبناني', lat: 33.8460, lng: 35.4900, rank: 1 },
  { en: 'Beirut Airport', ar: 'مطار بيروت', lat: 33.8208, lng: 35.4883, rank: 2 },
]

export const DAMASCUS_PLACES: BeirutPlace[] = [
  { en: 'Old City', ar: 'المدينة القديمة', lat: 33.5111, lng: 36.3064, rank: 1 },
  { en: 'Umayyad Mosque', ar: 'الجامع الأموي', lat: 33.5114, lng: 36.3066, rank: 1 },
  { en: 'Souq al-Hamidiyeh', ar: 'سوق الحميدية', lat: 33.5117, lng: 36.3058, rank: 2 },
  { en: 'Straight Street', ar: 'الشارع المستقيم', lat: 33.5095, lng: 36.3120, rank: 1, kind: 'street' },
  { en: 'Bab Sharqi', ar: 'باب شرقي', lat: 33.5103, lng: 36.3156, rank: 1 },
  { en: 'Bab Tuma', ar: 'باب توما', lat: 33.5143, lng: 36.3146, rank: 1 },
  { en: 'Bab Musalla', ar: 'باب مصلى', lat: 33.5062, lng: 36.3005, rank: 2 },
  { en: 'Midan', ar: 'الميدان', lat: 33.5020, lng: 36.2950, rank: 1 },
  { en: 'Mazzeh', ar: 'المزة', lat: 33.5010, lng: 36.2700, rank: 1 },
  { en: 'Mazzeh 86', ar: 'المزة ٨٦', lat: 33.4970, lng: 36.2620, rank: 2 },
  { en: 'Malki', ar: 'المالكي', lat: 33.5160, lng: 36.2800, rank: 2 },
  { en: 'Abu Rummaneh', ar: 'أبو رمانة', lat: 33.5170, lng: 36.2890, rank: 2 },
  { en: 'Salhiyeh', ar: 'الصالحية', lat: 33.5147, lng: 36.2950, rank: 2 },
  { en: 'Rawda', ar: 'الروضة', lat: 33.5170, lng: 36.2980, rank: 2 },
  { en: 'Qanawat', ar: 'القنوات', lat: 33.5085, lng: 36.3095, rank: 2 },
  { en: 'Qassaa', ar: 'القصاع', lat: 33.5142, lng: 36.3130, rank: 1 },
  { en: 'Haret el-Yahud', ar: 'حارة اليهود', lat: 33.5125, lng: 36.3110, rank: 1 },
  { en: 'Jobar', ar: 'جوبر', lat: 33.5290, lng: 36.3380, rank: 1 },
  { en: 'Qabun', ar: 'القابون', lat: 33.5400, lng: 36.3300, rank: 2 },
  { en: 'Marota City', ar: 'مدينة ماروتا', lat: 33.5300, lng: 36.3200, rank: 2 },
  { en: 'Eastern Ghouta', ar: 'الغوطة الشرقية', lat: 33.5000, lng: 36.3600, rank: 1 },
  { en: 'Harasta', ar: 'حرستا', lat: 33.5580, lng: 36.3650, rank: 2 },
  { en: 'Yarmuk', ar: 'اليرموك', lat: 33.4900, lng: 36.3050, rank: 1 },
  { en: 'Qadam', ar: 'القدم', lat: 33.4890, lng: 36.2950, rank: 2 },
  { en: 'Hajar el-Aswad', ar: 'الحجر الأسود', lat: 33.4930, lng: 36.2830, rank: 2 },
  { en: 'Jaramana', ar: 'جرمانا', lat: 33.4800, lng: 36.3500, rank: 1 },
  { en: 'Sitt Zeinab', ar: 'السيدة زينب', lat: 33.4600, lng: 36.3300, rank: 2 },
  { en: 'Kafr Sousa', ar: 'كفر سوسة', lat: 33.5100, lng: 36.2600, rank: 2 },
  { en: 'Muhajirin', ar: 'المهاجرين', lat: 33.5230, lng: 36.2830, rank: 2 },
  { en: 'Barada River', ar: 'نهر بردى', lat: 33.5120, lng: 36.3020, rank: 2 },
  { en: 'Mount Qasioun', ar: 'جبل قاسيون', lat: 33.5280, lng: 36.2830, rank: 1 },
  { en: 'National Museum', ar: 'المتحف الوطني', lat: 33.5120, lng: 36.2900, rank: 2 },
  { en: 'Città Universitaria', ar: 'المدينة الجامعية', lat: 33.5120, lng: 36.2850, rank: 2 },
  { en: 'Qasr el-Abed', ar: 'قصر العبد', lat: 33.5035, lng: 36.2930, rank: 2 },
  { en: 'Marge', ar: 'المرجة', lat: 33.5140, lng: 36.2960, rank: 2 },
  { en: 'Abbasid Square', ar: 'ساحة العباسيين', lat: 33.5060, lng: 36.3200, rank: 2 },
  { en: 'Umayyad Square', ar: 'ساحة الأمويين', lat: 33.5118, lng: 36.3030, rank: 2 },
  { en: 'Tahrir Square', ar: 'ساحة التحرير', lat: 33.5080, lng: 36.3050, rank: 2 },
  { en: 'Sarouja', ar: 'ساروجة', lat: 33.5150, lng: 36.3030, rank: 2 },
  { en: 'Baramkeh', ar: 'البرامكة', lat: 33.5140, lng: 36.3000, rank: 2 },
  { en: 'Khan Assad el-Basha', ar: 'خان أسعد الباشا', lat: 33.5110, lng: 36.3070, rank: 2 },
  { en: 'Qishla', ar: 'القشلة', lat: 33.5110, lng: 36.3050, rank: 2 },
  { en: 'Faraa Khatib', ar: 'فرع الخطيب', lat: 33.5090, lng: 36.3020, rank: 2 },
  { en: 'Faraa Filastin', ar: 'فرع فلسطين', lat: 33.5120, lng: 36.3090, rank: 2 },
  { en: 'Carlton Hotel', ar: 'فندق كارلتون', lat: 33.5145, lng: 36.2925, rank: 2 },
  { en: 'Four Seasons Hotel', ar: 'فندق الفورسيزونز', lat: 33.5120, lng: 36.2910, rank: 2 },
  { en: 'Sebki', ar: 'السبكي', lat: 33.5197, lng: 36.2887, rank: 2 },
  { en: 'Suq Bzuriye', ar: 'سوق البزورية', lat: 33.5107, lng: 36.3078, rank: 2 },
  { en: 'Khan es-Sabun', ar: 'خان الصابون', lat: 33.5114, lng: 36.3072, rank: 2 },
  { en: 'Khan er-Rez', ar: 'خان الرز', lat: 33.5112, lng: 36.3075, rank: 2 },
  { en: 'Maryamiye', ar: 'المريمية', lat: 33.5100, lng: 36.3118, rank: 2 },
  { en: 'Hariqa', ar: 'الحريقة', lat: 33.5099, lng: 36.3035, rank: 2 },
  { en: 'Halbuni', ar: 'الحلبوني', lat: 33.5115, lng: 36.2980, rank: 2 },
  { en: 'Tekiye Suleimaniye', ar: 'التكية السليمانية', lat: 33.5122, lng: 36.2914, rank: 2 },
  { en: 'Victoria Hotel', ar: 'فندق فيكتوريا', lat: 33.5138, lng: 36.2960, rank: 2 },
  { en: 'Sargon', ar: 'ساركون', lat: 33.5185, lng: 36.3095, rank: 2 },
  { en: 'Mazbuta', ar: 'المزبطة', lat: 33.5182, lng: 36.2904, rank: 2 },
  { en: 'Shaalan', ar: 'شارع الشعلان', lat: 33.5182, lng: 36.2904, rank: 2 },
  { en: 'Abu Nassif', ar: 'أبو نصيف', lat: 33.5107, lng: 36.3140, rank: 2 },
  { en: 'Qasr el-Azm', ar: 'قصر العظم', lat: 33.5106, lng: 36.3071, rank: 2 },
  { en: 'Qusur', ar: 'القصور', lat: 33.5180, lng: 36.3090, rank: 2 },
  { en: 'Baghdad Street', ar: 'شارع بغداد', lat: 33.5095, lng: 36.3270, rank: 2, kind: 'street' },
  { en: 'Al-Amin Street', ar: 'شارع الأمين', lat: 33.5112, lng: 36.3088, rank: 2, kind: 'street' },
  { en: 'Salhiyeh Street', ar: 'شارع الصالحية', lat: 33.5152, lng: 36.2938, rank: 2, kind: 'street' },
  { en: 'Aleppo Road', ar: 'طريق حلب', lat: 33.5225, lng: 36.3125, rank: 2, kind: 'street' },
  { en: 'Palestine Street', ar: 'شارع فلسطين', lat: 33.5098, lng: 36.3185, rank: 2, kind: 'street' },
  { en: 'Yarmuk Street', ar: 'شارع اليرموك', lat: 33.4930, lng: 36.3045, rank: 2, kind: 'street' },
  { en: 'Midan Street', ar: 'شارع الميدان', lat: 33.5045, lng: 36.2990, rank: 2, kind: 'street' },
  { en: 'Beirut Road', ar: 'طريق بيروت', lat: 33.5060, lng: 36.2700, rank: 2, kind: 'street' },
  { en: 'Airport Road', ar: 'طريق المطار', lat: 33.5000, lng: 36.3300, rank: 2, kind: 'street' },
  { en: 'Damascus', ar: 'دمشق', lat: 33.5111, lng: 36.3064, rank: 1 },
]

const AREA_ALIASES: Array<{ match: string[]; en: string; ar: string }> = [
  { match: ['piazza dei martiri', 'martyrs square', "martyrs' square", 'sahat al-shuhada', 'sahat al burj'], en: "Martyrs' Square", ar: 'ساحة الشهداء' },
  { match: ['gemmayzeh / sursock', 'gemmayzeh/sursock'], en: 'Gemmayzeh / Sursock', ar: 'الجميزة / سرسق' },
  { match: ['museo sursock, achrafieh', 'sursock museum', 'sursock'], en: 'Sursock Museum, Achrafieh', ar: 'متحف سرسق، الأشرفية' },
  { match: ['gemmayzeh', 'gemmayze', 'gummayzeh'], en: 'Gemmayzeh', ar: 'الجميزة' },
  { match: ['the egg', 'egg', 'l’uovo', "l'uovo"], en: 'The Egg', ar: 'البيضة' },
  { match: ['commodore', 'commodore hotel'], en: 'Commodore Hotel', ar: 'فندق كومودور' },
  { match: ['ras beirut'], en: 'Ras Beirut', ar: 'رأس بيروت' },
  { match: ['manara', 'al-manara'], en: 'Manara', ar: 'المنارة' },
  { match: ['ain el-mreisseh', 'ain el mreisseh', 'ain el-mreysseh'], en: 'Ain el-Mreisseh', ar: 'عين المريسة' },
  { match: ['golf club, ouzaï', 'golf club', 'golf club of lebanon'], en: 'Golf Club of Lebanon', ar: 'نادي الغولف اللبناني' },
  { match: ['biblioteca nazionale, sanayeh', 'national library', 'biblioteca nazionale'], en: 'National Library, Sanayeh', ar: 'المكتبة الوطنية، الصنائع' },
  { match: ['sanayeh'], en: 'Sanayeh', ar: 'الصنائع' },
  { match: ['hamra'], en: 'Hamra', ar: 'الحمرا' },
  { match: ['ashrafiye', 'ashrafieh', 'achrafieh'], en: 'Achrafieh', ar: 'الأشرفية' },
  { match: ['corniche'], en: 'Corniche', ar: 'الكورنيش' },
  { match: ['downtown', 'centro'], en: 'Downtown', ar: 'وسط المدينة' },
  { match: ['raouche', 'raouché'], en: 'Raouche', ar: 'الروشة' },
  { match: ['verdun'], en: 'Verdun', ar: 'فردان' },
  { match: ['mar mikhael'], en: 'Mar Mikhael', ar: 'مار مخايل' },
  { match: ['ouzaï', 'ouzai', 'ouzaʿi'], en: 'Ouzai', ar: 'الأوزاعي' },
  { match: ['città vecchia', 'old city', 'medina'], en: 'Old City', ar: 'المدينة القديمة' },
  { match: ['moschea degli omayyadi', 'moschea omayyadi', 'umayyad mosque'], en: 'Umayyad Mosque', ar: 'الجامع الأموي' },
  { match: ['suq el-hamidiye', 'suq el-hamidiyeh', 'souq al-hamidiyeh'], en: 'Souq al-Hamidiyeh', ar: 'سوق الحميدية' },
  { match: ['via diritta', 'straight street', 'via recta'], en: 'Straight Street', ar: 'الشارع المستقيم' },
  { match: ['bab sharqi'], en: 'Bab Sharqi', ar: 'باب شرقي' },
  { match: ['bab tuma'], en: 'Bab Tuma', ar: 'باب توما' },
  { match: ['bab musalla'], en: 'Bab Musalla', ar: 'باب مصلى' },
  { match: ['midan'], en: 'Midan', ar: 'الميدان' },
  { match: ['mazze 86'], en: 'Mazzeh 86', ar: 'المزة ٨٦' },
  { match: ['mazze', 'mazzeh'], en: 'Mazzeh', ar: 'المزة' },
  { match: ['malki'], en: 'Malki', ar: 'المالكي' },
  { match: ['abu rummane', 'abu rummaneh'], en: 'Abu Rummaneh', ar: 'أبو رمانة' },
  { match: ['salhiye', 'salhiyeh'], en: 'Salhiyeh', ar: 'الصالحية' },
  { match: ['rawda'], en: 'Rawda', ar: 'الروضة' },
  { match: ['qanawat'], en: 'Qanawat', ar: 'القنوات' },
  { match: ['qassaa'], en: 'Qassaa', ar: 'القصاع' },
  { match: ['haret el-yahud'], en: 'Haret el-Yahud', ar: 'حارة اليهود' },
  { match: ['jobar'], en: 'Jobar', ar: 'جوبر' },
  { match: ['qabun'], en: 'Qabun', ar: 'القابون' },
  { match: ['marota city'], en: 'Marota City', ar: 'مدينة ماروتا' },
  { match: ['ghuta', 'ghouta', 'eastern ghouta'], en: 'Eastern Ghouta', ar: 'الغوطة الشرقية' },
  { match: ['harasta'], en: 'Harasta', ar: 'حرستا' },
  { match: ['yarmuk', 'yarmouk'], en: 'Yarmuk', ar: 'اليرموك' },
  { match: ['qadam'], en: 'Qadam', ar: 'القدم' },
  { match: ['hajar el-aswad'], en: 'Hajar el-Aswad', ar: 'الحجر الأسود' },
  { match: ['jaramana'], en: 'Jaramana', ar: 'جرمانا' },
  { match: ['sitt zeinab'], en: 'Sitt Zeinab', ar: 'السيدة زينب' },
  { match: ['kafr suse', 'kafr sousa'], en: 'Kafr Sousa', ar: 'كفر سوسة' },
  { match: ['muhajirin'], en: 'Muhajirin', ar: 'المهاجرين' },
  { match: ['barada'], en: 'Barada River', ar: 'نهر بردى' },
  { match: ['qasioun', 'qasyiun'], en: 'Mount Qasioun', ar: 'جبل قاسيون' },
  { match: ['museo nazionale', 'national museum'], en: 'National Museum', ar: 'المتحف الوطني' },
  { match: ['città universitaria'], en: 'Città Universitaria', ar: 'المدينة الجامعية' },
  { match: ['qasr el-abed', 'palazzo abed'], en: 'Qasr el-Abed', ar: 'قصر العبد' },
  { match: ['marge'], en: 'Marge', ar: 'المرجة' },
  { match: ['piazza degli abbasidi', 'abbasid square'], en: 'Abbasid Square', ar: 'ساحة العباسيين' },
  { match: ['piazza degli omayyadi', 'umayyad square'], en: 'Umayyad Square', ar: 'ساحة الأمويين' },
  { match: ['piazzetta tahrir', 'tahrir square'], en: 'Tahrir Square', ar: 'ساحة التحرير' },
  { match: ['saruja', 'sarouja'], en: 'Sarouja', ar: 'ساروجة' },
  { match: ['baramke', 'baramkeh'], en: 'Baramkeh', ar: 'البرامكة' },
  { match: ['khan assad el-basha'], en: 'Khan Assad el-Basha', ar: 'خان أسعد الباشا' },
  { match: ['qishla'], en: 'Qishla', ar: 'القشلة' },
  { match: ['faraa khatib'], en: 'Faraa Khatib', ar: 'فرع الخطيب' },
  { match: ['faraa filastin'], en: 'Faraa Filastin', ar: 'فرع فلسطين' },
  { match: ['carlton'], en: 'Carlton Hotel', ar: 'فندق كارلتون' },
  { match: ['four seasons'], en: 'Four Seasons Hotel', ar: 'فندق الفورسيزونز' },
  { match: ['sebki', 'parco sebki'], en: 'Sebki', ar: 'السبكي' },
  { match: ['suq bzuriye', 'bzuriye'], en: 'Suq Bzuriye', ar: 'سوق البزورية' },
  { match: ['khan es-sabun', 'es-sabun'], en: 'Khan es-Sabun', ar: 'خان الصابون' },
  { match: ['khan er-rez'], en: 'Khan er-Rez', ar: 'خان الرز' },
  { match: ['maryamiye', 'mariamiye'], en: 'Maryamiye', ar: 'المريمية' },
  { match: ['hariqa'], en: 'Hariqa', ar: 'الحريقة' },
  { match: ['halbuni'], en: 'Halbuni', ar: 'الحلبوني' },
  { match: ['tekiye suleimaniye', 'tekiye'], en: 'Tekiye Suleimaniye', ar: 'التكية السليمانية' },
  { match: ['victoria hotel', 'victoria'], en: 'Victoria Hotel', ar: 'فندق فيكتوريا' },
  { match: ['sargon'], en: 'Sargon', ar: 'ساركون' },
  { match: ['mazbuta'], en: 'Mazbuta', ar: 'المزبطة' },
  { match: ['shaalan', 'shalaan'], en: 'Shaalan', ar: 'شارع الشعلان' },
  { match: ['abu nassif'], en: 'Abu Nassif', ar: 'أبو نصيف' },
  { match: ['qasr el-azm', 'palazzo azm', 'qasr el azm'], en: 'Qasr el-Azm', ar: 'قصر العظم' },
  { match: ['qusur'], en: 'Qusur', ar: 'القصور' },
  { match: ['via baghdad', 'baghdad street'], en: 'Baghdad Street', ar: 'شارع بغداد' },
  { match: ['via amin', 'al-amin street', 'via el-amin'], en: 'Al-Amin Street', ar: 'شارع الأمين' },
  { match: ['via salhiye', 'salhiyeh street'], en: 'Salhiyeh Street', ar: 'شارع الصالحية' },
  { match: ['via aleppo', 'aleppo road'], en: 'Aleppo Road', ar: 'طريق حلب' },
  { match: ['via palestina', 'palestine street'], en: 'Palestine Street', ar: 'شارع فلسطين' },
  { match: ['via yarmuk', 'yarmuk street'], en: 'Yarmuk Street', ar: 'شارع اليرموك' },
  { match: ['via midan', 'midan street'], en: 'Midan Street', ar: 'شارع الميدان' },
  { match: ['via beirut', 'beirut road'], en: 'Beirut Road', ar: 'طريق بيروت' },
  { match: ['airport road', 'via aeroporto'], en: 'Airport Road', ar: 'طريق المطار' },
  { match: ['suq el-hamidiye', 'suq el-hamidiyeh'], en: 'Souq al-Hamidiyeh', ar: 'سوق الحميدية' },
  { match: ['damasco', 'damascus'], en: 'Damascus', ar: 'دمشق' },
]

function normalizeLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function placeNamePair(value: string | undefined | null): { en: string; ar: string } | null {
  if (!value) return null
  const normalized = normalizeLabel(value)
  if (!normalized) return null
  for (const alias of AREA_ALIASES) {
    for (const pattern of alias.match) {
      if (normalized === normalizeLabel(pattern) || normalized.includes(normalizeLabel(pattern))) {
        return { en: alias.en, ar: alias.ar }
      }
    }
  }
  const direct = [...BEIRUT_PLACES, ...DAMASCUS_PLACES].find((place) => normalizeLabel(place.en) === normalized || normalizeLabel(place.ar) === normalized)
  return direct ? { en: direct.en, ar: direct.ar } : null
}

export function placeLabelForLang(value: string | undefined | null, lang: MapLang): string {
  if (!value) return ''
  const pair = placeNamePair(value)
  if (!pair) return value
  if (lang === 'en') return pair.en
  if (lang === 'ar') return pair.ar
  return `${pair.en} · ${pair.ar}`
}

export function bilingualPlaceLabel(value: string | undefined | null): string {
  return placeLabelForLang(value, 'both')
}

export function isBeirutZone(zone: { id: string; city?: string }): boolean {
  return zone.id === 'beirut' || (zone.city ?? '').trim().toLowerCase() === 'beirut'
}

export function isBilingualZone(zone: { id: string; city?: string }): boolean {
  const city = (zone.city ?? '').trim().toLowerCase()
  return zone.id === 'beirut' || zone.id === 'damasco'
    || city === 'beirut' || city === 'damasco' || city === 'damascus'
}

export function placesForZone(zone: { id: string; city?: string }): BeirutPlace[] {
  const city = (zone.city ?? '').trim().toLowerCase()
  if (zone.id === 'damasco' || city === 'damasco' || city === 'damascus') return DAMASCUS_PLACES
  return BEIRUT_PLACES
}
