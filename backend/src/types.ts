export type Language = 'am' | 'en';

export type DepartmentCode = 'EDU' | 'MEZ' | 'ABN' | 'ART' | 'DIS' | 'FAM' | 'MED' | 'GEN';

export const ALL_DEPARTMENT_CODES: DepartmentCode[] = [
  'EDU',
  'MEZ',
  'ABN',
  'ART',
  'DIS',
  'FAM',
  'MED',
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
}

export const DEPARTMENTS: DepartmentMeta[] = [
  {
    code: 'EDU',
    nameAm: 'ትምህርት ክፍል',
    nameEn: 'Education',
    descriptionAm: 'ነገረ ሃይማኖት፣ መጽሐፍ ቅዱስ፣ የቤተ ክርስቲያን ታሪክ እና መንፈሳዊ ሥልጠናዎች።',
    descriptionEn: 'Dogmatic theology, Holy Scripture, Church history, and graded catechetical instruction.',
    defaultScheduleAm: 'እሑድ ከጠዋቱ 2:00 – 4:30 ሰዓት',
    defaultScheduleEn: 'Sunday, 8:00 AM – 10:30 AM',
    roomOrHallAm: 'ዋናው የሰንበት ት/ቤት አዳራሽ',
    roomOrHallEn: 'Main Sunday School Hall',
  },
  {
    code: 'MEZ',
    nameAm: 'መዝሙር ክፍል',
    nameEn: 'Mezmur & Hymns',
    descriptionAm: 'የቅዱስ ያሬድ ዜማ፣ የዘወትር እና የበዓላት መዝሙራት፣ የከበሮ እና የጸናጽል ትምህርት።',
    descriptionEn: 'Liturgical chants of St. Yared, seasonal choir practice, kebero drum and sistrum training.',
    defaultScheduleAm: 'ቅዳሜ ከሰዓት 9:00 – 11:30 ሰዓት እና እሑድ',
    defaultScheduleEn: 'Saturday 3:00 PM – 5:30 PM & Sunday',
    roomOrHallAm: 'የመዝሙር ማሠልጠኛ ክፍል',
    roomOrHallEn: 'Choir Rehearsal Wing',
  },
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
  },
  {
    code: 'MED',
    nameAm: 'ሚዲያ ክፍል',
    nameEn: 'Media Dept',
    descriptionAm: 'የካቴድራሉ እና የሰንበት ት/ቤቱ ዲጂታል ሚዲያ፣ ፎቶግራፍ፣ ቪዲዮ ቀረጻ እና ቀጥታ ስርጭት አገልግሎት።',
    descriptionEn: 'Cathedral and Sunday School digital media, photography, video production, and livestream outreach.',
    defaultScheduleAm: 'ቅዳሜ ከሰዓት እና እሑድ በጉባኤ ሰዓታት',
    defaultScheduleEn: 'Saturdays & Sunday Assembly Hours',
    roomOrHallAm: 'የሚዲያ እና የስቱዲዮ ክፍል',
    roomOrHallEn: 'Media & Production Room',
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
  },
];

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
  fullName: string;
  baptismalName: string;
  gender: 'Male' | 'Female';
  age: number;
  educationLevel: string;
  phone: string;
  department: DepartmentCode;
  occupation: string;
  emergencyContact: string;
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
