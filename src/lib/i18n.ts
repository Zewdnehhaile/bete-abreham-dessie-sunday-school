import { Language } from '../../shared/types';

export function pickText(lang: Language, am: string, en: string): string {
  return lang === 'am' ? am : en;
}

export const COPY = {
  brandShort: { am: 'ቤተ አብርሃም', en: 'Bete Abreham' },
  officialName: {
    am: 'የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት',
    en: 'Dessie Debre Betel Holy Trinity & St. Gabriel Cathedral — Bete Abreham Sunday School',
  },
  diocese: {
    am: 'ደሴ፣ ደቡብ ወሎ ሀገረ ስብከት፣ አማራ ክልል፣ ኢትዮጵያ',
    en: 'Dessie, South Wollo Diocese, Amhara Region, Ethiopia',
  },
  jubileeBadge: {
    am: '፶ ኛ / 50 ዓመት ወርቃማ ኢዮቤልዩ · ከ1969 - 2019 ዓ.ም',
    en: '50th Golden Jubilee · 1969–2019 E.C.',
  },
  nav: {
    home: { am: 'መነሻ', en: 'Home' },
    jubilee: { am: '50ኛ ኢዮቤልዩ', en: '50th Jubilee' },
    history: { am: 'የ50 ዓመት ታሪክ', en: '50-Year History' },
    alumni: { am: 'የቀድሞ ተማሪዎች', en: 'Memory Wall' },
    departments: { am: 'ክፍሎች', en: 'Departments' },
    contact: { am: 'አድራሻ', en: 'Contact' },
  },
  ctaRegister: {
    am: 'በቦት ይመዝገቡ (@BeteAbrehamRegistrationBot)',
    en: 'Register via @BeteAbrehamRegistrationBot',
  },
  ctaChannel: {
    am: 'የቴሌግራም ቻናል (t.me/beteabrhamss)',
    en: 'Follow Channel (t.me/beteabrhamss)',
  },
};
