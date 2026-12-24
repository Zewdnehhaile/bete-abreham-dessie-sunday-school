export type Language = 'am' | 'en';

export type ActiveDepartmentCode =
  | 'PLN'
  | 'MED'
  | 'EDU'
  | 'PRG'
  | 'MEZ'
  | 'HR'
  | 'INF'
  | 'DEV'
  | 'FIN';

export type LegacyDepartmentCode = 'ABN' | 'ART' | 'DIS' | 'FAM' | 'GEN';

export type DepartmentCode = ActiveDepartmentCode | LegacyDepartmentCode;

export type MainDepartmentCode =
  | 'PLN'
  | 'MED'
  | 'EDU_MAIN'
  | 'MEM_MAIN'
  | 'INF_MAIN'
  | 'ECO_MAIN'
  | 'FIN_MAIN';

export const ACTIVE_DEPARTMENT_CODES: ActiveDepartmentCode[] = [
  'PLN',
  'MED',
  'EDU',
  'PRG',
  'MEZ',
  'HR',
  'INF',
  'DEV',
  'FIN',
];

export const ALL_DEPARTMENT_CODES: DepartmentCode[] = [
  ...ACTIVE_DEPARTMENT_CODES,
  'ABN',
  'ART',
  'DIS',
  'FAM',
  'GEN',
];

export type AdminRole = 'super_admin' | 'admin' | 'teacher';

export type RecordStatus = 'pending' | 'approved' | 'rejected';

export interface DepartmentMeta {
  code: DepartmentCode;
  nameAm: string;
  nameEn: string;
  descriptionAm: string;
  descriptionEn: string;
  defaultScheduleAm: string;
  defaultScheduleEn: string;
  roomOrHallAm: string;
  roomOrHallEn: string;
  mainDepartmentCode?: MainDepartmentCode;
  isLegacy?: boolean;
}

export interface MainDepartmentMeta {
  code: MainDepartmentCode;
  nameAm: string;
  nameEn: string;
  hasSubGroups: boolean;
  /** Populated when hasSubGroups is false (standalone main coordinator). */
  directDepartmentCode?: ActiveDepartmentCode;
  /** Mapped sub-department codes (empty for standalone mains PLN and MED). */
  subDepartmentCodes: ActiveDepartmentCode[];
}

/**
 * Exact 7 Main Coordinators -> 7 Sub-Departments org chart hierarchy:
 * - PLN & MED are standalone mains (no sub-group).
 * - EDU_MAIN has 3 sub-groups: EDU, PRG, MEZ.
 * - MEM_MAIN has 1 sub-group: HR.
 * - INF_MAIN has 1 sub-group: INF.
 * - ECO_MAIN has 1 sub-group: DEV.
 * - FIN_MAIN has 1 sub-group: FIN.
 */
export const MAIN_DEPARTMENTS: MainDepartmentMeta[] = [
  {
    code: 'PLN',
    nameAm: 'ዕቅድ፣ ጥናት እና ምርምር ማስተባበሪያ',
    nameEn: 'Planning, Study & Research Coordination',
    hasSubGroups: false,
    directDepartmentCode: 'PLN',
    subDepartmentCodes: [],
  },
  {
    code: 'MED',
    nameAm: 'ሚዲያ እና ሕዝብ ግንኙነት ማስተባበሪያ',
    nameEn: 'Media & Public Relations Coordination',
    hasSubGroups: false,
    directDepartmentCode: 'MED',
    subDepartmentCodes: [],
  },
  {
    code: 'EDU_MAIN',
    nameAm: 'የትምህርት እና አቀበተ እምነት ማስተባበሪያ',
    nameEn: 'Education & Faith Preservation Coordination',
    hasSubGroups: true,
    subDepartmentCodes: ['EDU', 'PRG', 'MEZ'],
  },
  {
    code: 'MEM_MAIN',
    nameAm: 'የአባላት እና ተቋም አደረጃጀት ማስተባበሪያ',
    nameEn: 'Members & Institutional Organization Coordination',
    hasSubGroups: true,
    subDepartmentCodes: ['HR'],
  },
  {
    code: 'INF_MAIN',
    nameAm: 'መረጃ እና ወቅታዊ ጉዳይ ማስተባበሪያ',
    nameEn: 'Information & Current Affairs Coordination',
    hasSubGroups: true,
    subDepartmentCodes: ['INF'],
  },
  {
    code: 'ECO_MAIN',
    nameAm: 'ምጣኔ ሀብት እና ማኅበራዊ አገልግሎት ማስተባበሪያ',
    nameEn: 'Economic & Social Services Coordination',
    hasSubGroups: true,
    subDepartmentCodes: ['DEV'],
  },
  {
    code: 'FIN_MAIN',
    nameAm: 'ሒሳብ እና ንብረት አስተዳደር ዋና ማስተባበሪያ',
    nameEn: 'Accounts & Property Administration Main Coordination',
    hasSubGroups: true,
    subDepartmentCodes: ['FIN'],
  },
];

/** Active selectable departments matching the official 7-main / 7-sub org chart (2 standalone + 7 sub-groups). */
export const DEPARTMENTS: DepartmentMeta[] = [
  {
    code: 'PLN',
    nameAm: 'ዕቅድ፣ ጥናት እና ምርምር ማስተባበሪያ',
    nameEn: 'Planning, Study & Research',
    descriptionAm: 'የሰንበት ት/ቤቱ ስትራቴጂክ ዕቅድ፣ ጥናት፣ ምርምር እና የአፈጻጸም ግምገማ።',
    descriptionEn: 'Strategic planning, research studies, institutional assessment, and annual roadmaps.',
    defaultScheduleAm: 'እሑድ ከጠዋቱ 2:30 – 4:30 ሰዓት',
    defaultScheduleEn: 'Sunday, 8:30 AM – 10:30 AM',
    roomOrHallAm: 'የዕቅድ እና ጥናት ቢሮ',
    roomOrHallEn: 'Planning & Research Office',
    mainDepartmentCode: 'PLN',
  },
  {
    code: 'MED',
    nameAm: 'ሚዲያ እና ሕዝብ ግንኙነት ማስተባበሪያ',
    nameEn: 'Media & Public Relations',
    descriptionAm: 'የካቴድራሉ እና የሰንበት ት/ቤቱ ዲጂታል ሚዲያ፣ ፎቶግራፍ፣ ቪዲዮ ቀረጻ እና የሕዝብ ግንኙነት።',
    descriptionEn: 'Digital media, photography, video production, public relations, and livestream outreach.',
    defaultScheduleAm: 'ቅዳሜ ከሰዓት እና እሑድ በጉባኤ ሰዓታት',
    defaultScheduleEn: 'Saturdays & Sunday Assembly Hours',
    roomOrHallAm: 'የሚዲያ እና የስቱዲዮ ክፍል',
    roomOrHallEn: 'Media & Production Room',
    mainDepartmentCode: 'MED',
  },
  {
    code: 'EDU',
    nameAm: 'ትምህርት እና ስልጠና ክፍል',
    nameEn: 'Education & Training',
    descriptionAm: 'ነገረ ሃይማኖት፣ መጽሐፍ ቅዱስ፣ የቤተ ክርስቲያን ታሪክ እና መንፈሳዊ ሥልጠናዎች።',
    descriptionEn: 'Dogmatic theology, Holy Scripture, Church history, and graded catechetical training.',
    defaultScheduleAm: 'እሑድ ከጠዋቱ 2:00 – 4:30 ሰዓት',
    defaultScheduleEn: 'Sunday, 8:00 AM – 10:30 AM',
    roomOrHallAm: 'ዋናው የሰንበት ት/ቤት አዳራሽ',
    roomOrHallEn: 'Main Sunday School Hall',
    mainDepartmentCode: 'EDU_MAIN',
  },
  {
    code: 'PRG',
    nameAm: 'መርሐ ግብርና ጉባኤያት ክፍል',
    nameEn: 'Programs & Gatherings',
    descriptionAm: 'የሰንበት እና የበዓላት መርሐ ግብሮች፣ መንፈሳዊ ጉባኤያት እና የዝግጅት አስተባባሪነት።',
    descriptionEn: 'Weekly assemblies, feast-day programs, spiritual conferences, and event coordination.',
    defaultScheduleAm: 'እሑድ ጠዋት እና በበዓላት ቀናት',
    defaultScheduleEn: 'Sundays & Feast Days',
    roomOrHallAm: 'ዋናው ጉባኤ አዳራሽ',
    roomOrHallEn: 'Main Assembly Hall',
    mainDepartmentCode: 'EDU_MAIN',
  },
  {
    code: 'MEZ',
    nameAm: 'መዝሙር እና ሥነ ጥበባት ክፍል',
    nameEn: 'Hymns, Choir & Arts',
    descriptionAm: 'የቅዱስ ያሬድ ዜማ፣ መዝሙራት፣ የከበሮ እና የጸናጽል ትምህርት፣ መንፈሳዊ ድራማና ሥነ ጥበብ።',
    descriptionEn: 'Liturgical chants of St. Yared, choir, instruments, sacred drama, and devotional arts.',
    defaultScheduleAm: 'ቅዳሜ ከሰዓት 9:00 – 11:30 ሰዓት እና እሑድ',
    defaultScheduleEn: 'Saturday 3:00 PM – 5:30 PM & Sunday',
    roomOrHallAm: 'የመዝሙር እና ሥነ ጥበብ ክፍል',
    roomOrHallEn: 'Choir & Arts Rehearsal Wing',
    mainDepartmentCode: 'EDU_MAIN',
  },
  {
    code: 'HR',
    nameAm: 'የሰው ሀብት አስተዳደር ክፍል',
    nameEn: 'Human Resources Management',
    descriptionAm: 'የአባላት ምዝገባ፣ ምደባ፣ ሥነ ምግባር ክትትል እና የተቋማዊ አደረጃጀት አስተዳደር።',
    descriptionEn: 'Member enrollment, placement, attendance stewardship, conduct, and organizational HR.',
    defaultScheduleAm: 'እሑድ ጠዋት እና በጉባኤ ሰዓታት',
    defaultScheduleEn: 'Sundays & All Assembly Hours',
    roomOrHallAm: 'የአባላት እና የሰው ሀብት ቢሮ',
    roomOrHallEn: 'Members & HR Office',
    mainDepartmentCode: 'MEM_MAIN',
  },
  {
    code: 'INF',
    nameAm: 'መረጃ እና የውስጥ ግንኙነት ክፍል',
    nameEn: 'Information & Internal Communication',
    descriptionAm: 'የአባላት መረጃ አያያዝ፣ የውስጥ መልዕክት ማስተላለፍ እና ወቅታዊ ጉዳዮች ክትትል።',
    descriptionEn: 'Member records, internal announcements, coordination notices, and current affairs.',
    defaultScheduleAm: 'እሑድ ጠዋት እና በሳምንት ውስጥ',
    defaultScheduleEn: 'Sundays & Midweek Coordination',
    roomOrHallAm: 'የመረጃ እና ጽሕፈት ቤት',
    roomOrHallEn: 'Information & Secretariat Office',
    mainDepartmentCode: 'INF_MAIN',
  },
  {
    code: 'DEV',
    nameAm: 'ልማት እና በጎአድራጎት ክፍል',
    nameEn: 'Development & Charity',
    descriptionAm: 'የልማት ሥራዎች፣ የገቢ ማስገኛ እንቅስቃሴዎች እና የማኅበራዊ በጎ አድራጎት አገልግሎት።',
    descriptionEn: 'Development initiatives, fundraising, community outreach, and charitable service.',
    defaultScheduleAm: 'ቅዳሜ ከሰዓት እና እሑድ ከቅዳሴ በኋላ',
    defaultScheduleEn: 'Saturday Afternoon & Sunday After Liturgy',
    roomOrHallAm: 'የልማት እና በጎአድራጎት ክፍል',
    roomOrHallEn: 'Development & Charity Room',
    mainDepartmentCode: 'ECO_MAIN',
  },
  {
    code: 'FIN',
    nameAm: 'በጀት እና ንብረት አስተዳደር ክፍል',
    nameEn: 'Budget & Property Management',
    descriptionAm: 'የሰንበት ት/ቤቱ ሒሳብ፣ በጀት አፈጻጸም፣ የንብረት ቁጥጥር እና ኦዲት ድጋፍ።',
    descriptionEn: 'Financial accounting, budgeting, inventory stewardship, and asset administration.',
    defaultScheduleAm: 'እሑድ ከቅዳሴ በኋላ',
    defaultScheduleEn: 'Sunday Following Divine Liturgy',
    roomOrHallAm: 'የሒሳብ እና ንብረት ቢሮ',
    roomOrHallEn: 'Finance & Property Office',
    mainDepartmentCode: 'FIN_MAIN',
  },
];

/** Legacy department definitions kept strictly for backwards-compatibility with existing records. */
export const LEGACY_DEPARTMENTS: DepartmentMeta[] = [
  {
    code: 'ABN',
    nameAm: 'አብነት ትምህርት',
    nameEn: 'Abnet / Traditional Church Learning',
    descriptionAm: 'ንባብ፣ ዳዊት፣ ግዕዝ ቋንቋ፣ ቅዳሴ እና ጥንታዊ የቤተ ክርስቲያን ትውፊት።',
    descriptionEn: 'Traditional Ge’ez reading, Psalms, liturgical Kidase, and classical Orthodox scholarship.',
    defaultScheduleAm: 'ማክሰኞ፣ ሐሙስ እና እሑድ ጠዋት',
    defaultScheduleEn: 'Tue, Thu & Sunday Mornings',
    roomOrHallAm: 'የአብነት ጉባኤ ቤት',
    roomOrHallEn: 'Abnet Heritage Courtyard',
    mainDepartmentCode: 'EDU_MAIN',
    isLegacy: true,
  },
  {
    code: 'ART',
    nameAm: 'ኪነ ጥበብ ክፍል',
    nameEn: 'Spiritual Arts & Drama',
    descriptionAm: 'መንፈሳዊ ድራማ፣ ሥነ ጽሑፍ፣ ቅኔ፣ መንፈሳዊ ሥዕል እና የበዓላት መርሐ ግብር ዝግጅት።',
    descriptionEn: 'Sacred drama, devotional poetry, liturgical literature, iconography, and feast-day pageantry.',
    defaultScheduleAm: 'ቅዳሜ ከሰዓት 8:00 – 10:30 ሰዓት',
    defaultScheduleEn: 'Saturday, 2:00 PM – 4:30 PM',
    roomOrHallAm: 'የኪነ ጥበብ ክፍል 2',
    roomOrHallEn: 'Arts Studio Room 2',
    mainDepartmentCode: 'EDU_MAIN',
    isLegacy: true,
  },
  {
    code: 'DIS',
    nameAm: 'ሥነ ምግባርና ቁጥጥር',
    nameEn: 'Discipline & Guidance',
    descriptionAm: 'የተማሪዎች ሥነ ምግባር፣ የመገኘት ክትትል፣ መንፈሳዊ ምክር እና የካቴድራል ሥርዓት።',
    descriptionEn: 'Student conduct, attendance stewardship, pastoral guidance, and cathedral order.',
    defaultScheduleAm: 'እሑድ ጠዋት እና በጉባኤ ሰዓታት',
    defaultScheduleEn: 'Sundays & All Assembly Hours',
    roomOrHallAm: 'የአመራር እና የምክር ቢሮ',
    roomOrHallEn: 'Guidance & Stewardship Office',
    mainDepartmentCode: 'MEM_MAIN',
    isLegacy: true,
  },
  {
    code: 'FAM',
    nameAm: 'ቤተሰብ ክፍል',
    nameEn: 'Family Section',
    descriptionAm: 'የወላጆች፣ የቤተሰብ አባላት እና የሕፃናት መንፈሳዊ ትስስር እና አብሮ መማሪያ።',
    descriptionEn: 'Christian family fellowship, parental catechesis, and household faith formation.',
    defaultScheduleAm: 'እሑድ ከጠዋቱ 3:00 – 5:00 ሰዓት',
    defaultScheduleEn: 'Sunday, 9:00 AM – 11:00 AM',
    roomOrHallAm: 'የቤተሰብ ጉባኤ አዳራሽ',
    roomOrHallEn: 'Family Fellowship Hall',
    mainDepartmentCode: 'MEM_MAIN',
    isLegacy: true,
  },
  {
    code: 'GEN',
    nameAm: 'አጠቃላይ',
    nameEn: 'General',
    descriptionAm: 'የአባላት ምዝገባ፣ አጠቃላይ የሰንበት ት/ቤት አገልግሎት እና የበጎ አድራጎት እንቅስቃሴ።',
    descriptionEn: 'General membership, cathedral hospitality, outreach, and 50th Jubilee coordination.',
    defaultScheduleAm: 'እሑድ ከቅዳሴ በኋላ',
    defaultScheduleEn: 'Sunday Following Divine Liturgy',
    roomOrHallAm: 'አጠቃላይ አዳራሽ',
    roomOrHallEn: 'Cathedral Assembly Hall',
    isLegacy: true,
  },
];

export const ALL_DEPARTMENTS: DepartmentMeta[] = [...DEPARTMENTS, ...LEGACY_DEPARTMENTS];

export function findDepartmentMeta(code?: string): DepartmentMeta | undefined {
  if (!code) return undefined;
  return ALL_DEPARTMENTS.find((d) => d.code === code);
}

export function findMainDepartmentMeta(code?: string): MainDepartmentMeta | undefined {
  if (!code) return undefined;
  return MAIN_DEPARTMENTS.find((m) => m.code === code);
}

export function findMainDepartmentForDeptCode(code?: string): MainDepartmentMeta | undefined {
  if (!code) return undefined;
  const direct = MAIN_DEPARTMENTS.find((m) => m.directDepartmentCode === code || m.code === code);
  if (direct) return direct;
  const bySub = MAIN_DEPARTMENTS.find((m) => (m.subDepartmentCodes as string[]).includes(code));
  if (bySub) return bySub;
  const meta = findDepartmentMeta(code);
  if (meta?.mainDepartmentCode) return findMainDepartmentMeta(meta.mainDepartmentCode);
  return undefined;
}

export function getSubDepartmentsForMain(mainCode?: string): DepartmentMeta[] {
  const main = findMainDepartmentMeta(mainCode);
  if (!main || !main.hasSubGroups) return [];
  return main.subDepartmentCodes
    .map((code) => DEPARTMENTS.find((d) => d.code === code))
    .filter((d): d is DepartmentMeta => Boolean(d));
}

export function formatDepartmentHierarchyLabel(
  student: {
    department: DepartmentCode;
    mainDepartment?: MainDepartmentCode;
    subDepartment?: DepartmentCode;
  },
  lang: Language
): string {
  const dept = findDepartmentMeta(student.subDepartment || student.department);
  const main = findMainDepartmentMeta(student.mainDepartment) || findMainDepartmentForDeptCode(student.department);
  if (main && !main.hasSubGroups) {
    return `${main.code} · ${lang === 'am' ? main.nameAm : main.nameEn}`;
  }
  if (main && dept) {
    return `${lang === 'am' ? main.nameAm : main.nameEn} → ${dept.code} · ${lang === 'am' ? dept.nameAm : dept.nameEn}`;
  }
  if (dept) {
    return `${dept.code} · ${lang === 'am' ? dept.nameAm : dept.nameEn}`;
  }
  return student.department;
}

export function composeEmergencyContact(
  name?: string,
  relation?: string,
  phone?: string,
  fallback?: string
): string {
  const n = String(name || '').trim();
  const r = String(relation || '').trim();
  const p = String(phone || '').trim();
  if (!n && !p) return String(fallback || '').trim();
  const left = r ? `${n} (${r})` : n;
  return [left, p].filter(Boolean).join(' - ');
}

export function deriveAgeFromBirthDate(birthDate?: string): number | undefined {
  const raw = String(birthDate || '').trim();
  if (!raw) return undefined;
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    // Ignore Ethiopian Calendar years (~1900-2025 vs GC) only if clearly EC (< 1920? Wait: GC 1930-2025 or EC 1930-2019).
    if (year >= 1925 && year <= new Date().getFullYear() - 4 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const now = new Date();
      let age = now.getFullYear() - year;
      if (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day)) {
        age -= 1;
      }
      if (age >= 4 && age <= 99) return age;
    }
  }
  const yearOnly = raw.match(/^(\d{4})$/);
  if (yearOnly) {
    const y = Number(yearOnly[1]);
    const age = new Date().getFullYear() - y;
    if (age >= 4 && age <= 99) return age;
  }
  return undefined;
}

export const ALUMNI_ERAS = [
  '1969–1979 ዓ.ም',
  '1980–1989 ዓ.ም',
  '1990–1999 ዓ.ም',
  '2000–2009 ዓ.ም',
  '2010–2019 ዓ.ም',
] as const;

export interface TimelineMilestone {
  id: string;
  yearEc: string;
  yearGc: string;
  titleAm: string;
  titleEn: string;
  summaryAm: string;
  summaryEn: string;
}

export interface JubileeEventItem {
  id: string;
  dateLabelAm: string;
  dateLabelEn: string;
  timeLabel: string;
  titleAm: string;
  titleEn: string;
  locationAm: string;
  locationEn: string;
}

export interface DepartmentScheduleItem {
  code: DepartmentCode;
  scheduleAm: string;
  scheduleEn: string;
  hallAm: string;
  hallEn: string;
  coordinator?: string;
}

export interface PublicSiteConfig {
  jubileeTargetIso: string;
  countdownHeadlineAm: string;
  countdownHeadlineEn: string;
  contactPhone: string;
  streetLandmarkAm: string;
  streetLandmarkEn: string;
  googleMapsUrl: string;
  telegramChannelUrl: string;
  telegramBotUrl: string;
  timeline: TimelineMilestone[];
  jubileeEvents: JubileeEventItem[];
  departmentSchedules: DepartmentScheduleItem[];
  churchPhotoDataUrl?: string;
  updatedAt?: string;
}

export interface AlumniMemory {
  id: string;
  fullName: string;
  era: string;
  department: DepartmentCode;
  contactHandle: string;
  attendingJubilee: boolean;
  memoryText: string;
  photoDataUrl?: string;
  status: RecordStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface StudentEditableFields {
  // Section 1: የግል መረጃ (Personal Information)
  fullName: string;
  serviceTitle?: string;
  gender: 'Male' | 'Female';
  birthDate?: string;
  age: number;
  birthPlace?: string;
  maritalStatus?: string;
  baptismalName: string;
  motherName?: string;
  confessorName?: string;
  confessorPhone?: string;

  // Section 2: አድራሻና የመገኛ መረጃ (Address & Contact Information)
  city?: string;
  subCity?: string;
  kebele?: string;
  neighborhood?: string;
  phone: string;
  email?: string;
  houseNumber?: string;

  // Section 3: የአደጋ ጊዜ ተጠሪ (Emergency Contact)
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  emergencyContact: string;

  // Section 4: የትምህርት እና የሙያ መረጃ (Education & Occupation Information)
  educationLevel: string;
  fieldOfStudy?: string;
  occupation: string;
  workSector?: string;

  // Section 5: መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ (Spiritual Life & Sunday School Experience)
  spiritualEducationLevel?: string;
  yearJoinedEc?: string;
  servedOtherSundaySchool?: 'yes' | 'no';
  previousSundaySchoolInfo?: string;

  // Section 6: የክፍልና የአገልግሎት ምርጫ (Department & Service Selection — Org Chart)
  mainDepartment?: MainDepartmentCode;
  subDepartment?: DepartmentCode;
  department: DepartmentCode;
  preferredSkills?: string;

  // Section 7: የቃል ኪዳንና የዲስፕሊን ማእቀፍ + ፎቶ (Covenant Pledge & Photo)
  pledgeAccepted?: boolean;
  memberSignature?: string;
  pledgeSignedAt?: string;
  photoDataUrl: string;
}

export interface StudentRecord extends StudentEditableFields {
  id: string;
  idNumber: string;
  telegramId?: string;
  telegramUsername?: string;
  parentTelegramId?: string;
  status: RecordStatus;
  editStatus?: 'none' | 'pending';
  pendingEdits?: Partial<StudentEditableFields>;
  createdAt: string;
  updatedAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  idNumber: string;
  department: DepartmentCode;
  date: string;
  sessionLabel: string;
  method: 'qr' | 'manual';
  markedBy: string;
  createdAt: string;
}

export interface LessonItem {
  id: string;
  department: DepartmentCode;
  titleAm: string;
  titleEn: string;
  summaryAm: string;
  summaryEn: string;
  contentUrlOrBody: string;
  scheduleNoteAm: string;
  scheduleNoteEn: string;
  createdBy: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  studentId?: string;
  studentName: string;
  telegramId?: string;
  department: DepartmentCode;
  type: 'leave' | 'inquiry';
  message: string;
  status: 'open' | 'replied' | 'closed';
  adminReply?: string;
  repliedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser {
  id: string;
  username: string;
  fullName: string;
  role: AdminRole;
  departments: DepartmentCode[];
  email?: string;
  telegramId?: string;
  active: boolean;
  createdAt: string;
}

export interface BroadcastLog {
  id: string;
  targetDepartment: DepartmentCode | 'ALL';
  message: string;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  sentBy: string;
  createdAt: string;
}

export type ChannelPostLanguage = 'am' | 'en' | 'both';

export type ChannelPostCategory =
  | 'sunday_lesson'
  | 'feast_event'
  | 'choir_mezmur'
  | 'jubilee_update'
  | 'general_notice';

export interface ChannelIntegrationStatus {
  configured: boolean;
  channelHandle: string;
  botMode: 'dedicated' | 'shared' | 'missing';
  botUsername?: string;
}

export interface ChannelIntegrationAdminView extends ChannelIntegrationStatus {
  hasDedicatedToken: boolean;
  hasSharedEnvToken: boolean;
  updatedAt?: string;
}

export interface ChannelPostRecord {
  id: string;
  channelHandle: string;
  messageText: string;
  category?: ChannelPostCategory;
  language?: ChannelPostLanguage;
  hasImage: boolean;
  imageDataUrl?: string;
  telegramMessageId?: number;
  aiGenerated?: boolean;
  postedBy: string;
  createdAt: string;
}

export type GalleryCategory = 'heritage' | 'liturgy' | 'education' | 'fellowship' | 'events';

export interface GalleryItem {
  id: string;
  titleAm: string;
  titleEn: string;
  captionAm?: string;
  captionEn?: string;
  category: GalleryCategory;
  imageDataUrl: string;
  dateLabel?: string;
  uploadedBy: string;
  createdAt: string;
}
