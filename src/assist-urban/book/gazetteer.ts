/** Place gazetteer extracted from the book "Damasco" (Lorenzo Trombetta,
 *  Paesi Edizioni, 2026):
 *  - canonical names aligned with the bilingual map labels (map-places.ts);
 *  - literal aliases found in the Italian text;
 *  - page references from the book's own "Indice dei luoghi" (pp. 242-243).
 *
 *  The page index is used only as a disambiguator: every assigned place must
 *  still be literally mentioned in the story excerpt. No place is invented. */

export interface BookPlaceEntry {
  name: string
  /** Normalised aliases matched case-insensitively against the story text. */
  aliases: string[]
  /** Book pages listed in "Indice dei luoghi". */
  pages: number[]
  /** 1 = broad city/district, 2 = neighbourhood, 3 = street/landmark. */
  specificity: 1 | 2 | 3
}

function range(from: number, to: number): number[] {
  const out: number[] = []
  for (let page = from; page <= to; page += 1) out.push(page)
  return out
}

export const DAMASCUS_BOOK_PLACES: BookPlaceEntry[] = [
  { name: 'Damascus', aliases: ['damasco', 'damascus'], pages: [], specificity: 1 },
  { name: 'Old City', aliases: ['città vecchia', 'citta vecchia', 'medina', 'old city'], pages: [8, ...range(16, 23), ...range(84, 88), ...range(94, 97), 100, 107, 127, 134, 140, 155, 164, 168, 176, 180, ...range(194, 204)], specificity: 1 },
  { name: 'Eastern Ghouta', aliases: ['ghuta', 'ghouta'], pages: [...range(14, 26), ...range(92, 97), 129, 130, ...range(140, 149), 154, 161, 207, 212, 220], specificity: 1 },
  { name: 'Barada River', aliases: ['barada'], pages: [...range(12, 16), 21, ...range(98, 103), 108, 119], specificity: 2 },

  { name: 'Umayyad Mosque', aliases: ['moschea degli omayyadi', 'moschea omayyadi', 'grande moschea'], pages: [15, 33, 43, 65, 68, 76, 204], specificity: 3 },
  { name: 'Straight Street', aliases: ['via diritta', 'via recta', 'strada diritta'], pages: [49, ...range(54, 60), ...range(165, 171), 196], specificity: 3 },
  { name: 'Bab Sharqi', aliases: ['bab sharqi'], pages: [26, ...range(54, 70), 205, 208], specificity: 2 },
  { name: 'Bab Tuma', aliases: ['bab tuma'], pages: [26, ...range(49, 57), 68, 128, 153, 165, 169, 203, 204], specificity: 2 },
  { name: 'Bab Musalla', aliases: ['bab musalla'], pages: [84, 86, 87], specificity: 2 },
  { name: 'Bab Srije', aliases: ['bab srije'], pages: [71], specificity: 2 },
  { name: 'Midan', aliases: ['midan'], pages: [14, ...range(84, 104), 140, 141, 147, 168, ...range(203, 208)], specificity: 2 },
  { name: 'Mazzeh', aliases: ['mazze', 'mazzeh'], pages: [13, 62, 205], specificity: 2 },
  { name: 'Mazzeh 86', aliases: ['mazze 86', 'mazzeh 86'], pages: [13, 73], specificity: 2 },
  { name: 'Malki', aliases: ['malki'], pages: [122, 180], specificity: 2 },
  { name: 'Abu Rummaneh', aliases: ['abu rummane', 'abu rummaneh'], pages: [37], specificity: 2 },
  { name: 'Salhiyeh', aliases: ['salhiye', 'salhiyeh'], pages: [83, 94], specificity: 2 },
  { name: 'Rawda', aliases: ['rawda'], pages: [16, 83, 104, 116, 150], specificity: 3 },
  { name: 'Qanawat', aliases: ['qanawat'], pages: [72], specificity: 2 },
  { name: 'Qassaa', aliases: ['qassaa'], pages: [181, ...range(202, 207), 214, 220], specificity: 2 },
  { name: 'Haret el-Yahud', aliases: ['haret el-yahud', 'quartiere ebraico'], pages: [49, 165, 166, 186], specificity: 2 },
  { name: 'Jobar', aliases: ['jobar'], pages: [24, 77, ...range(129, 137), 145, ...range(153, 157), 175, 184], specificity: 2 },
  { name: 'Qabun', aliases: ['qabun'], pages: [13, 24], specificity: 2 },
  { name: 'Marota City', aliases: ['marota city'], pages: [13, 137], specificity: 2 },
  { name: 'Harasta', aliases: ['harasta'], pages: [13, 153, 154], specificity: 2 },
  { name: 'Yarmuk', aliases: ['yarmuk', 'yarmouk'], pages: [71, ...range(138, 147), 195, 196, 197], specificity: 2 },
  { name: 'Qadam', aliases: ['qadam'], pages: [90, 102, 139], specificity: 2 },
  { name: 'Hajar el-Aswad', aliases: ['hajar el-aswad'], pages: [144, 146, 150], specificity: 2 },
  { name: 'Jaramana', aliases: ['jaramana'], pages: [147, 148, 149, 150, 168], specificity: 2 },
  { name: 'Sitt Zeinab', aliases: ['sitt zeinab'], pages: range(149, 158), specificity: 2 },
  { name: 'Kafr Sousa', aliases: ['kafr suse', 'kafr sousa'], pages: [213, 218, 219], specificity: 2 },
  { name: 'Muhajirin', aliases: ['muhajirin'], pages: [15, 26], specificity: 2 },
  { name: 'Mount Qasioun', aliases: ['qasioun', 'qasyiun', 'qasiun'], pages: [15, 16], specificity: 2 },
  { name: 'Jabal Ahmar', aliases: ['jabal ahmar', 'monte mazze'], pages: [15, 16], specificity: 2 },
  { name: 'National Museum', aliases: ['museo nazionale', 'national museum'], pages: [27, 76, 135], specificity: 3 },
  { name: 'Città Universitaria', aliases: ['città universitaria', 'citta universitaria'], pages: [21, ...range(77, 81)], specificity: 2 },
  { name: 'Qasr el-Abed', aliases: ['qasr el-abed', 'palazzo abed'], pages: [], specificity: 3 },
  { name: 'Marge', aliases: ['marge'], pages: [58, 92, 93, 103, 123], specificity: 2 },
  { name: 'Abbasid Square', aliases: ['piazza degli abbasidi', 'abbasid square'], pages: [23, ...range(128, 130), 154, 162, 207], specificity: 3 },
  { name: 'Umayyad Square', aliases: ['piazza degli omayyadi', 'umayyad square'], pages: [19, 23], specificity: 3 },
  { name: 'Tahrir Square', aliases: ['piazzetta tahrir', 'tahrir square'], pages: [214], specificity: 3 },
  { name: 'Sarouja', aliases: ['saruja', 'sarouja'], pages: [16, 71, 92, 96], specificity: 2 },
  { name: 'Baramkeh', aliases: ['baramke', 'baramkeh'], pages: [78, 109, 114, 206], specificity: 2 },
  { name: 'Khan Assad el-Basha', aliases: ['khan assad el-basha', 'khan assaad el-basha', 'khan assad', 'khan assaad'], pages: range(40, 44), specificity: 3 },
  { name: 'Khan er-Rez', aliases: ['khan er-rez'], pages: [31], specificity: 3 },
  { name: 'Khan es-Sabun', aliases: ['khan es-sabun', 'es-sabun'], pages: [31], specificity: 3 },
  { name: 'Suq Bzuriye', aliases: ['suq bzuriye', 'bzuriye'], pages: [30], specificity: 3 },
  { name: 'Suq el-Hamidiyeh', aliases: ['suq el-hamidiye', 'suq el-hamidiyeh', 'suq el-hamidiya', 'hamidiye'], pages: [97], specificity: 3 },
  { name: 'Suq el-Harir', aliases: ['suq el-harir'], pages: [31], specificity: 3 },
  { name: 'Suq el-Mozaik', aliases: ['suq el-mozaik'], pages: [31], specificity: 3 },
  { name: 'Suq el-Dahab', aliases: ['suq el-dahab'], pages: [30], specificity: 3 },
  { name: 'Suq el-Jeled', aliases: ['suq el-jeled'], pages: [31], specificity: 3 },
  { name: 'Suq el-Attarin', aliases: ['suq el-attarin'], pages: [31], specificity: 3 },
  { name: 'Suq el-Habbalin', aliases: ['suq el-habbalin'], pages: [31], specificity: 3 },
  { name: 'Suq en-Nahhasin', aliases: ['suq en-nahhasin'], pages: [31], specificity: 3 },
  { name: 'Suq en-Najjarin', aliases: ['suq en-najjarin'], pages: [31], specificity: 3 },
  { name: 'Suq es-Sabbaghin', aliases: ['suq es-sabbaghin'], pages: [31], specificity: 3 },
  { name: 'Suq es-Sagha', aliases: ['suq es-sagha'], pages: [31], specificity: 3 },
  { name: 'Suq es-Suf', aliases: ['suq es-suf'], pages: [31], specificity: 3 },
  { name: 'Qishla', aliases: ['qishla'], pages: [59, 166, 170, 171, 182, 198], specificity: 3 },
  { name: 'Faraa Khatib', aliases: ['faraa khatib', 'faraa el-khatib'], pages: [20, ...range(214, 218)], specificity: 3 },
  { name: 'Faraa Filastin', aliases: ['faraa filastin', 'sezione palestina'], pages: [188, 189, 190, 191, 208, 209], specificity: 3 },
  { name: 'Faraa el-Arbain', aliases: ['faraa el-arbain'], pages: [214], specificity: 3 },
  { name: 'Carlton Hotel', aliases: ['carlton'], pages: [110, 111, 117, 219], specificity: 3 },
  { name: 'Four Seasons Hotel', aliases: ['four seasons'], pages: [74, 119], specificity: 3 },
  { name: 'Qasr el-Azm', aliases: ['qasr el-azm', 'palazzo azm'], pages: [42], specificity: 3 },
  { name: 'Palazzo presidenziale', aliases: ['palazzo presidenziale'], pages: [15, 96, 110, 116, 171], specificity: 3 },
  { name: 'Piazza Arnus', aliases: ['piazza arnus'], pages: [214], specificity: 3 },
  { name: 'Qemariye', aliases: ['qemariye'], pages: [48, 68, 128], specificity: 2 },
  { name: 'Dweila', aliases: ['dweila'], pages: [54], specificity: 2 },
  { name: 'Maryamiye', aliases: ['maryamiye', 'mariamiye'], pages: range(50, 57), specificity: 2 },
  { name: 'Hariqa', aliases: ['hariqa'], pages: [62, 63, 64, 65, 93, 112], specificity: 2 },
  { name: 'Halbuni', aliases: ['halbuni'], pages: [71], specificity: 2 },
  { name: 'Hayy el-Wurud', aliases: ['hayy el-wurud'], pages: [72], specificity: 2 },
  { name: 'Jazmatiye', aliases: ['jazmatiye'], pages: [86, 87], specificity: 2 },
  { name: 'Akrad', aliases: ['akrad'], pages: [26], specificity: 2 },
  { name: 'Hajjira', aliases: ['hajjira'], pages: [149, 150, 151, 152, 158], specificity: 2 },
  { name: 'Tekiye Suleimaniye', aliases: ['tekiye suleimaniye', 'tekiye'], pages: [72, 76, 119], specificity: 3 },
  { name: 'Tellett el-Hijara', aliases: ['tellet el-hijara', 'tellett el-hijara'], pages: [166, 171], specificity: 2 },
  { name: 'Scuola Tahjiz', aliases: ['scuola tahjiz'], pages: [24], specificity: 3 },
  { name: 'Sebki', aliases: ['sebki'], pages: [22, 23, 24, 25], specificity: 3 },
  { name: 'Shaalan', aliases: ['shaalan', 'shalaan'], pages: [159, 160, 161, 162], specificity: 2 },
  { name: 'Shaghur', aliases: ['shaghur'], pages: [94], specificity: 2 },
  { name: 'Sitt Ruqaya', aliases: ['sitt ruqaya'], pages: [53, 155], specificity: 2 },
  { name: 'Abu Nassif', aliases: ['abu nassif'], pages: [126], specificity: 3 },
  { name: 'Camera di Commercio', aliases: ['camera di commercio'], pages: [33, 34, 63, 114], specificity: 3 },
  { name: 'Dar el-Baath', aliases: ['dar el-baath'], pages: [13], specificity: 3 },
  { name: 'Biblioteca nazionale', aliases: ['biblioteca nazionale'], pages: [13], specificity: 3 },
  { name: 'Daraya', aliases: ['daraya'], pages: [13, 218], specificity: 2 },
  { name: 'Darwishiye', aliases: ['darwishiye'], pages: [63], specificity: 2 },
  { name: 'Erbin', aliases: ['erbin'], pages: [129, 148], specificity: 2 },
  { name: 'Midhat Basha', aliases: ['midhat basha'], pages: [70, 97], specificity: 3 },
  { name: 'Qusur', aliases: ['qusur'], pages: [107, 130, 153, 181], specificity: 2 },
  { name: 'Rawiya', aliases: ['rawiya'], pages: [154], specificity: 2 },
  { name: 'Sargon', aliases: ['sargon'], pages: [107, ...range(121, 124)], specificity: 3 },
  { name: 'Mazbuta', aliases: ['mazbuta'], pages: [200, 220, 221], specificity: 3 },
  { name: 'Victoria Hotel', aliases: ['victoria'], pages: [98, 99, 104], specificity: 3 },
  { name: 'Somariye', aliases: ['somariye'], pages: [13], specificity: 2 },
  { name: 'Via Aleppo', aliases: ['via aleppo'], pages: [214], specificity: 3 },
  { name: 'Via Amin', aliases: ['via amin', 'via el-amin'], pages: [53, 140, 165, 171, 194], specificity: 3 },
  { name: 'Baghdad Street', aliases: ['via baghdad', 'baghdad street'], pages: [130, 207, 214], specificity: 3 },
]
