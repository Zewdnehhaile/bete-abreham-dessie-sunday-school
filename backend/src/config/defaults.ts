import { DEPARTMENTS, PublicSiteConfig } from '../types.js';

export const DEFAULT_PUBLIC_SITE_CONFIG: PublicSiteConfig = {
  jubileeTargetIso: '2027-09-12T08:00:00+03:00',
  countdownHeadlineAm: '፶ ኛ / 50 ዓመት ወርቃማ ኢዮቤልዩ — ከ1969 - 2019 ዓ.ም',
  countdownHeadlineEn: '50th Golden Jubilee Celebration — 1969 to 2019 E.C.',
  contactPhone: '',
  streetLandmarkAm: 'ደሴ፣ ደቡብ ወሎ ሀገረ ስብከት፣ አማራ ክልል፣ ኢትዮጵያ',
  streetLandmarkEn: 'Dessie, South Wollo Diocese, Amhara Region, Ethiopia',
  googleMapsUrl: 'https://maps.google.com/?q=Dessie,Ethiopia',
  telegramChannelUrl: 'https://t.me/beteabrhamss',
  telegramBotUrl: 'https://t.me/BeteAbrehamRegistrationBot',
  timeline: [
    {
      id: 'ms-1969',
      yearEc: '1969 ዓ.ም',
      yearGc: '1976/77 G.C.',
      titleAm: 'የቤተ አብርሃም ሰንበት ት/ቤት ምሥረታ',
      titleEn: 'Founding of Bete Abreham Sunday School',
      summaryAm:
        'በደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል አገልጋዮችና ካህናት አበው ጥረት የመጀመሪያው የወጣቶች መንፈሳዊ ጉባኤ ተመሠረተ።',
      summaryEn:
        'Established at Dessie Debre Betel Holy Trinity & St. Gabriel Cathedral by clergy and devoted youth elders to nurture Orthodox Christian instruction.',
    },
    {
      id: 'ms-1982',
      yearEc: '1982 ዓ.ም',
      yearGc: '1989/90 G.C.',
      titleAm: 'የመዝሙር እና የአብነት ክፍሎች መስፋፋት',
      titleEn: 'Expansion of St. Yared Choir & Abnet Studies',
      summaryAm:
        'የቅዱስ ያሬድ ዜማ እና የግዕዝ አብነት ትምህርት በመደበኛ መርሐ ግብር ተደራጅተው በመቶዎች የሚቆጠሩ ተማሪዎችን ማፍራት ጀመሩ።',
      summaryEn:
        'Structured liturgical chant training and classical Ge’ez Abnet classes began formally training hundreds of youth in the South Wollo Diocese.',
    },
    {
      id: 'ms-1996',
      yearEc: '1996 ዓ.ም',
      yearGc: '2003/04 G.C.',
      titleAm: 'የሰንበት ት/ቤት ሕንፃ እና ኪነ ጥበብ አገልግሎት',
      titleEn: 'Cathedral Hall & Spiritual Arts Ministry',
      summaryAm:
        'የኪነ ጥበብ፣ የድራማ እና የሥነ ጽሑፍ ክፍል ተቋቁሞ በካቴድራሉ ታላላቅ በዓላት ላይ መንፈሳዊ ሥራዎችን ማቅረብ ጀመረ።',
      summaryEn:
        'Dedicated Spiritual Arts, sacred drama, and devotional literature ministry launched to enrich major cathedral feast celebrations.',
    },
    {
      id: 'ms-2009',
      yearEc: '2009 ዓ.ም',
      yearGc: '2016/17 G.C.',
      titleAm: 'የቤተሰብ ክፍል እና የትውልድ ትስስር',
      titleEn: 'Family Section & Intergenerational Outreach',
      summaryAm:
        'ወላጆችን እና ሕፃናትን በአንድነት የሚያቅፍ የቤተሰብ ክፍል ተከፍቶ የካቴድራሉን መንፈሳዊ አገልግሎት አጠናከረ።',
      summaryEn:
        'Launched the Family Section to unite parents, children, and youth mentors in shared weekly scripture study and parish stewardship.',
    },
    {
      id: 'ms-2019',
      yearEc: '2019 ዓ.ም',
      yearGc: '2026/27 G.C.',
      titleAm: '፶ ኛ / 50 ዓመት ወርቃማ ኢዮቤልዩ',
      titleEn: '50th Golden Jubilee Homecoming',
      summaryAm:
        'ግማሽ ምዕተ ዓመት የዘለቀውን የጸጋ አገልግሎት የቀድሞ ተማሪዎች፣ ወላጆች፣ ካህናት እና የአሁኑ ትውልድ በአንድነት የሚያከብሩበት ታላቅ የኢዮቤልዩ በዓል።',
      summaryEn:
        'Half a century of faithful Orthodox service celebrated by five decades of alumni, clergy, families, and current students in Dessie.',
    },
  ],
  jubileeEvents: [
    {
      id: 'ev-vigil',
      dateLabelAm: 'ቅዳሜ — ዋዜማ',
      dateLabelEn: 'Saturday — Jubilee Eve',
      timeLabel: '16:00 – 20:00 (10:00 – 2:00 LT)',
      titleAm: 'የቀድሞ ተማሪዎች መንፈሳዊ የምስጋና ጉባኤ እና የፎቶ ዓውደ ርዕይ',
      titleEn: 'Alumni Thanksgiving Assembly & 50-Year Archival Exhibition',
      locationAm: 'ደብረ ቤቴል ካቴድራል አዳራሽ',
      locationEn: 'Debre Betel Cathedral Main Hall',
    },
    {
      id: 'ev-liturgy',
      dateLabelAm: 'እሑድ — ዋናው የኢዮቤልዩ በዓል',
      dateLabelEn: 'Sunday — Golden Jubilee Feast',
      timeLabel: '06:00 – 12:30 (12:00 – 6:30 LT)',
      titleAm: 'ቅዳሴ፣ ታላቅ የመዝሙር መርሐ ግብር እና የ፶ኛ ዓመት የክብር መታሰቢያ',
      titleEn: 'Solemn Divine Liturgy, Choir Cantata & 50th Jubilee Commemoration',
      locationAm: 'ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ዐውደ ምሕረት',
      locationEn: 'Holy Trinity & St. Gabriel Cathedral Sanctuary Courtyard',
    },
    {
      id: 'ev-youth',
      dateLabelAm: 'እሑድ ከሰዓት',
      dateLabelEn: 'Sunday Afternoon',
      timeLabel: '14:00 – 17:00 (8:00 – 11:00 LT)',
      titleAm: 'የትውልድ ትስስር፣ የምስክርነት መድረክ እና የበጎ አድራጎት ስጦታ',
      titleEn: 'Intergenerational Fellowship, Alumni Testimonies & Charity Dedication',
      locationAm: 'የሰንበት ት/ቤት ቅጥር ግቢ',
      locationEn: 'Bete Abreham Sunday School Compound',
    },
  ],
  departmentSchedules: DEPARTMENTS.map((d) => ({
    code: d.code,
    scheduleAm: d.defaultScheduleAm,
    scheduleEn: d.defaultScheduleEn,
    hallAm: d.roomOrHallAm,
    hallEn: d.roomOrHallEn,
    coordinator: '',
  })),
};
