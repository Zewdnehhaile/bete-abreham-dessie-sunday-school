export interface EthiopianDateParts {
  year: number;
  month: number; // 1..13
  day: number; // 1..30 (or 1..5/6 for Pagume)
}

export const ETHIOPIAN_MONTHS: Array<{ num: number; am: string; en: string }> = [
  { num: 1, am: 'መስከረም', en: 'Meskerem' },
  { num: 2, am: 'ጥቅምት', en: 'Tikimt' },
  { num: 3, am: 'ኅዳር', en: 'Hidar' },
  { num: 4, am: 'ታኅሣሥ', en: 'Tahsas' },
  { num: 5, am: 'ጥር', en: 'Tir' },
  { num: 6, am: 'የካቲት', en: 'Yekatit' },
  { num: 7, am: 'መጋቢት', en: 'Megabit' },
  { num: 8, am: 'ሚያዝያ', en: 'Miyazia' },
  { num: 9, am: 'ግንቦት', en: 'Ginbot' },
  { num: 10, am: 'ሰኔ', en: 'Sene' },
  { num: 11, am: 'ሐምሌ', en: 'Hamle' },
  { num: 12, am: 'ነሐሴ', en: 'Nehase' },
  { num: 13, am: 'ጳጉሜ', en: 'Pagume' },
];

const JD_EPOCH_OFFSET_ETHIOPIC = 1723856;

export function isEthiopianLeapYear(ethYear: number): boolean {
  return ethYear % 4 === 3;
}

export function getEthiopianMonthDays(ethYear: number, ethMonth: number): number {
  if (ethMonth === 13) {
    return isEthiopianLeapYear(ethYear) ? 6 : 5;
  }
  return 30;
}

function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

function jdnToGregorian(jdn: number): { year: number; month: number; day: number } {
  const f = jdn + 1401 + Math.floor((Math.floor((4 * jdn + 274277) / 146097) * 3) / 4) - 38;
  const e = 4 * f + 3;
  const g = Math.floor((e % 1461) / 4);
  const h = 5 * g + 2;
  const day = Math.floor((h % 153) / 5) + 1;
  const month = ((Math.floor(h / 153) + 2) % 12) + 1;
  const year = Math.floor(e / 1461) - 4716 + Math.floor((12 + 2 - month) / 12);
  return { year, month, day };
}

export function isoToEthiopianDate(isoDate: string): EthiopianDateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  const now = new Date();
  const gy = match ? Number(match[1]) : now.getFullYear();
  const gm = match ? Number(match[2]) : now.getMonth() + 1;
  const gd = match ? Number(match[3]) : now.getDate();

  const jdn = gregorianToJdn(gy, gm, gd);
  const r = (jdn - JD_EPOCH_OFFSET_ETHIOPIC) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor((jdn - JD_EPOCH_OFFSET_ETHIOPIC) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  return { year, month, day };
}

export function ethiopianToIsoDate(ethYear: number, ethMonth: number, ethDay: number): string {
  const maxDay = getEthiopianMonthDays(ethYear, ethMonth);
  const safeDay = Math.max(1, Math.min(maxDay, ethDay));
  const safeMonth = Math.max(1, Math.min(13, ethMonth));
  const jdn =
    JD_EPOCH_OFFSET_ETHIOPIC +
    365 +
    365 * (ethYear - 1) +
    Math.floor(ethYear / 4) +
    30 * safeMonth +
    safeDay -
    31;
  const { year, month, day } = jdnToGregorian(jdn);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatEthiopianDate(isoDate: string, lang: 'am' | 'en' = 'am'): string {
  const et = isoToEthiopianDate(isoDate);
  const monthMeta = ETHIOPIAN_MONTHS.find((m) => m.num === et.month) || ETHIOPIAN_MONTHS[0];
  if (lang === 'am') {
    return `${monthMeta.am} ${et.day}, ${et.year} ዓ.ም`;
  }
  return `${monthMeta.en} ${et.day}, ${et.year} E.C.`;
}
