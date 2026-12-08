import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { DEPARTMENTS, Language, StudentRecord } from '../../shared/types';
import { pickText } from '../lib/i18n';

interface DigitalIdCardProps {
  student: StudentRecord;
  lang: Language;
}

export function DigitalIdCard({ student, lang }: DigitalIdCardProps) {
  const [flipped, setFlipped] = useState(false);
  const [qrUrl, setQrUrl] = useState<string>('');
  const dept = DEPARTMENTS.find((d) => d.code === student.department) || DEPARTMENTS[6];

  useEffect(() => {
    let active = true;
    const payload = `BAB:${student.idNumber}:${student.id}`;
    QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      color: { dark: '#3D2314', light: '#FAF6EE' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [student.id, student.idNumber]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#6D4422]">
          {flipped
            ? pickText(lang, 'የኋላ ገጽ (QR እና የአደጋ ጊዜ መረጃ)', 'Back Side (QR & Emergency Info)')
            : pickText(lang, 'የፊት ገጽ (የአባልነት መታወቂያ)', 'Front Side (Member ID)')}
        </span>
        <button
          type="button"
          onClick={() => setFlipped((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium text-[#5C1616] border border-[#C5933A] rounded-lg hover:bg-[#F2EADB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {flipped
            ? pickText(lang, 'ወደ ፊት አዙር', 'Show Front')
            : pickText(lang, 'ወደ ኋላ አዙር (QR)', 'Flip to Back (QR)')}
        </button>
      </div>

      {!flipped ? (
        <div className="rounded-xl border-2 border-[#C5933A] bg-[#FAF6EE] overflow-hidden shadow-sm">
          {/* Header */}
          <div className="bg-[#5C1616] px-4 py-3 border-b-4 border-[#D4A24C] flex items-center gap-3">
            <img
              src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
              alt="50th Jubilee Crest"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border-2 border-[#D4A24C] bg-[#FAF6EE] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#FAF6EE] truncate">
                የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል
              </p>
              <p className="text-[11px] font-medium text-[#E8C784] truncate">
                ቤተ አብርሃም ሰንበት ት/ቤት · ፶ኛ ዓመት ኢዮቤልዩ (1969–2019 ዓ.ም)
              </p>
              <p className="text-[10px] text-[#F5E8CE]/90 truncate">
                Dessie Debre Betel Cathedral — Bete Abreham Sunday School
              </p>
            </div>
          </div>

          {/* Body */}
          <div className="p-4 flex flex-col sm:flex-row gap-4 items-start">
            <div className="w-28 shrink-0 space-y-2">
              <div className="w-28 h-34 rounded-lg border-2 border-[#C5933A] bg-[#EFE6D5] overflow-hidden flex items-center justify-center">
                {student.photoDataUrl ? (
                  <img
                    src={student.photoDataUrl}
                    alt={student.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <span className="text-xs text-[#6D4422]">No Photo</span>
                )}
              </div>
              <div className="bg-[#5C1616] text-[#FAF6EE] text-center py-1 px-2 rounded text-[11px] font-mono-tabular font-semibold">
                {student.idNumber}
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-2.5 text-sm">
              <div>
                <div className="text-[11px] text-[#6D4422]">
                  {pickText(lang, 'ሙሉ ስም', 'Full Name')}
                </div>
                <div className="font-bold text-base text-[#3D2314] truncate">{student.fullName}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#6D4422]">
                  {pickText(lang, 'የክርስትና ስም', 'Baptismal Name')}
                </div>
                <div className="font-semibold text-[#5C1616] truncate">{student.baptismalName || '—'}</div>
              </div>
              <div className="pt-1 border-t border-[#DFD2BA]">
                <div className="text-[11px] text-[#6D4422]">
                  {pickText(lang, 'ክፍል', 'Department')}
                </div>
                <div className="font-semibold text-[#5C1616]">
                  {dept.code} · {dept.nameAm} ({dept.nameEn})
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div>
                  <span className="text-[#6D4422] block">{pickText(lang, 'ጾታ', 'Gender')}</span>
                  <span className="font-semibold text-[#3D2314]">{student.gender}</span>
                </div>
                <div>
                  <span className="text-[#6D4422] block">{pickText(lang, 'ዕድሜ', 'Age')}</span>
                  <span className="font-semibold text-[#3D2314] tabular-nums">{student.age}</span>
                </div>
                <div>
                  <span className="text-[#6D4422] block">{pickText(lang, 'ሁኔታ', 'Status')}</span>
                  <span className="font-semibold text-[#5C1616] uppercase">{student.status}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border-2 border-[#C5933A] bg-[#FAF6EE] overflow-hidden shadow-sm">
          <div className="bg-[#5C1616] px-4 py-2.5 border-b-4 border-[#D4A24C]">
            <p className="text-xs font-semibold text-[#FAF6EE] text-center">
              {pickText(
                lang,
                'የአባልነት ማረጋገጫ እና የአደጋ ጊዜ መረጃ',
                'Member Verification & Emergency Info'
              )}
            </p>
          </div>
          <div className="p-4 flex flex-col sm:flex-row gap-4 items-center">
            <div className="w-36 shrink-0 text-center space-y-1.5">
              <div className="p-2 bg-white border-2 border-[#C5933A] rounded-lg inline-block">
                {qrUrl ? (
                  <img src={qrUrl} alt={`QR ${student.idNumber}`} className="w-28 h-28" />
                ) : (
                  <div className="w-28 h-28 bg-[#F2EADB]" />
                )}
              </div>
              <div className="font-mono-tabular text-xs font-semibold text-[#5C1616]">{student.idNumber}</div>
            </div>

            <div className="flex-1 space-y-2.5 text-xs">
              <div>
                <span className="text-[#6D4422] block">{pickText(lang, 'የተረጋገጠ ስልክ', 'Verified Phone')}</span>
                <span className="font-mono-tabular font-semibold text-sm text-[#3D2314]">{student.phone || '—'}</span>
              </div>
              <div>
                <span className="text-[#6D4422] block">
                  {pickText(lang, 'የአደጋ ጊዜ ተጠሪ', 'Emergency Contact')}
                </span>
                <span className="font-semibold text-sm text-[#5C1616]">{student.emergencyContact || '—'}</span>
              </div>
              <div className="pt-2 border-t border-[#DFD2BA] text-[#6D4422] leading-relaxed">
                {pickText(
                  lang,
                  'ይህ መታወቂያ የደሴ ደብረ ቤቴል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት ንብረት ነው።',
                  'Property of Dessie Debre Betel Cathedral — Bete Abreham Sunday School, South Wollo Diocese.'
                )}
              </div>
              <div className="text-[#5C1616] font-medium">
                Telegram: t.me/beteabrhamss · @BeteAbrehamRegistrationBot
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
