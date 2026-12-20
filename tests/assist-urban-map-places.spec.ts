import { describe, expect, it } from 'vitest'
import { BEIRUT_PLACES, DAMASCUS_PLACES, bilingualPlaceLabel, isBeirutZone, placeLabelForLang, placeNamePair } from '../src/assist-urban/map-places'

describe('bilingual map place labels', () => {
  it('maps the Varchi and Beirut areas to English + Arabic labels', () => {
    expect(placeNamePair('Piazza dei Martiri')).toEqual({ en: "Martyrs' Square", ar: 'ساحة الشهداء' })
    expect(placeNamePair('Manara')).toEqual({ en: 'Manara', ar: 'المنارة' })
    expect(placeNamePair('Gemmayzeh / Sursock')).toEqual({ en: 'Gemmayzeh / Sursock', ar: 'الجميزة / سرسق' })
    expect(placeNamePair('Golf Club, Ouzaï')).toEqual({ en: 'Golf Club of Lebanon', ar: 'نادي الغولف اللبناني' })
    expect(bilingualPlaceLabel('Gemmayzeh')).toBe('Gemmayzeh · الجميزة')
    expect(bilingualPlaceLabel('Hamra')).toBe('Hamra · الحمرا')
    expect(bilingualPlaceLabel('Unknown place')).toBe('Unknown place')
    expect(placeLabelForLang('Manara', 'en')).toBe('Manara')
    expect(placeLabelForLang('Manara', 'ar')).toBe('المنارة')
    expect(placeLabelForLang('Manara', 'both')).toBe('Manara · المنارة')
  })

  it('always pairs English and Arabic in the Beirut gazetteer', () => {
    for (const place of BEIRUT_PLACES) {
      expect(place.en.trim()).toBeTruthy()
      expect(place.ar.trim()).toBeTruthy()
      expect(/\p{Script=Arabic}/u.test(place.ar)).toBe(true)
    }
    expect(isBeirutZone({ id: 'beirut', city: 'Beirut' })).toBe(true)
    expect(isBeirutZone({ id: 'dz_hamra_96e0', city: 'Beirut' })).toBe(true)
    expect(isBeirutZone({ id: 'scicli', city: 'Scicli' })).toBe(false)
  })
})

describe('Damascus bilingual map place labels', () => {
  it('keeps every Damascus map place with an Arabic label', () => {
    expect(DAMASCUS_PLACES.length).toBeGreaterThan(40)
    for (const place of DAMASCUS_PLACES) {
      expect(place.en.trim()).toBeTruthy()
      expect(/\p{Script=Arabic}/u.test(place.ar)).toBe(true)
    }
    expect(placeNamePair('Abu Nassif')).toEqual({ en: 'Abu Nassif', ar: 'أبو نصيف' })
    expect(placeNamePair('Tekiye Suleimaniye')).toEqual({ en: 'Tekiye Suleimaniye', ar: 'التكية السليمانية' })
    expect(placeNamePair('Baghdad Street')).toEqual({ en: 'Baghdad Street', ar: 'شارع بغداد' })
    expect(placeNamePair('Victoria')).toEqual({ en: 'Victoria Hotel', ar: 'فندق فيكتوريا' })
    expect(placeNamePair('Al-Amin Street')).toEqual({ en: 'Al-Amin Street', ar: 'شارع الأمين' })
    expect(placeNamePair('اليرموك')).toEqual({ en: 'Yarmuk', ar: 'اليرموك' })
    expect(DAMASCUS_PLACES.filter((place) => place.kind === 'street').length).toBeGreaterThanOrEqual(8)
  })
})
