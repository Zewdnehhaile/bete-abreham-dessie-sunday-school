import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, CalendarCheck, Download, LogOut, ShieldCheck } from 'lucide-react';
import {
  AttendanceRecord,
  DepartmentScheduleItem,
  Language,
  LessonItem,
  StudentRecord,
} from '../../shared/types';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { apiFetch, fetchAuthenticatedBlobUrl, setAuthToken } from '../lib/api';
import { pickText } from '../lib/i18n';

interface ParentPortalData {
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  lessons: LessonItem[];
  schedules: DepartmentScheduleItem[];
}

export function ParentPortal() {
  const [lang, setLang] = useState<Language>('am');
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [portalCode, setPortalCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<ParentPortalData | null>(null);
  const widgetContainerRef = useRef<HTMLDivElement | null>(null);

  // Enforce noindex meta tag on hidden Parent Portal route
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const loadPortal = async () => {
    const res = await apiFetch<ParentPortalData>('/api/parent/portal');
    setData(res);
    setAuthenticated(true);
  };

  useEffect(() => {
    let active = true;
    apiFetch<{ user: { role: string } }>('/api/auth/me')
      .then(async (me) => {
        if (!active) return;
        if (me.user?.role === 'parent') {
          await loadPortal();
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Mount official Telegram Login Widget when unauthenticated
  useEffect(() => {
    if (authenticated || checking || !widgetContainerRef.current) return;
    const botUsername = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'BeteAbrehamRegistrationBot';

    (window as unknown as { onTelegramParentAuth?: (tgUser: Record<string, unknown>) => void }).onTelegramParentAuth =
      async (tgUser: Record<string, unknown>) => {
        setError(null);
        setSubmitting(true);
        try {
          const res = await apiFetch<{ token: string }>('/api/auth/telegram', {
            method: 'POST',
            body: JSON.stringify({ widgetData: tgUser }),
          });
          setAuthToken(res.token);
          await loadPortal();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setSubmitting(false);
        }
      };

    const container = widgetContainerRef.current;
    container.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', botUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-onauth', 'onTelegramParentAuth(user)');
    script.setAttribute('data-request-access', 'write');
    container.appendChild(script);
  }, [authenticated, checking]);

  const handlePortalCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/telegram', {
        method: 'POST',
        body: JSON.stringify({ portalCode }),
      });
      setAuthToken(res.token);
      await loadPortal();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPng = async (student: StudentRecord) => {
    const url = await fetchAuthenticatedBlobUrl(`/api/parent/id-card/${student.id}?side=combined`);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${student.idNumber}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAuthToken(null);
    setAuthenticated(false);
    setData(null);
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-6 text-sm text-[#6D4422]">
        Verifying family session...
      </div>
    );
  }

  if (!authenticated || !data) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#C5933A] bg-[#F4ECE0] p-8 space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
              alt="Crest"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full border border-[#C5933A] object-cover"
            />
            <div>
              <h1 className="font-editorial text-xl font-bold text-[#5C1616]">
                {pickText(lang, 'የወላጅ እና የተማሪ ፖርታል', 'Parent & Student Family Portal')}
              </h1>
              <p className="text-xs text-[#6D4422]">Verified via @BeteAbrehamRegistrationBot</p>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs text-[#3D2314] leading-relaxed">
              {pickText(
                lang,
                'መታወቂያዎን፣ የመገኘት ታሪክዎን እና ትምህርቶችን ለማየት በቴሌግራም ይግቡ።',
                'Sign in with the Telegram account linked to your approved student record.'
              )}
            </p>
            <div ref={widgetContainerRef} className="min-h-10 flex justify-center" />
          </div>

          <div className="border-t border-[#DFD2BA] pt-4 space-y-3">
            <div className="text-xs font-semibold text-[#5C1616] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {pickText(
                  lang,
                  'ወይም በ @BeteAbrehamRegistrationBot የ /portal_code ኮድ ይግቡ',
                  'Or enter 6-digit /portal_code from @BeteAbrehamRegistrationBot'
                )}
              </span>
            </div>
            <form onSubmit={handlePortalCodeSubmit} className="flex gap-2">
              <input
                type="text"
                required
                value={portalCode}
                onChange={(e) => setPortalCode(e.target.value)}
                placeholder="6-digit code"
                className="flex-1 px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold bg-[#5C1616] text-[#FAF6EE] rounded-lg cursor-pointer"
              >
                Verify
              </button>
            </form>
          </div>

          {error && <div className="p-3 rounded-lg bg-[#5C1616]/10 text-xs text-[#5C1616]">{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-[#3D2314]">
      <header className="border-b border-[#DFD2BA] bg-[#F4ECE0] px-6 h-16 flex items-center justify-between">
        <div className="font-editorial text-lg font-bold text-[#5C1616]">
          {pickText(lang, 'ቤተ አብርሃም — የወላጅ እና የተማሪ ፖርታል', 'Bete Abreham — Family Portal')}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'am' ? 'en' : 'am'))}
            className="px-3 py-1.5 text-xs font-semibold border border-[#C5933A] rounded-lg text-[#5C1616] cursor-pointer"
          >
            {lang === 'am' ? 'EN' : 'አማ'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5C1616] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{pickText(lang, 'ውጣ', 'Logout')}</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {data.students.map((stu) => (
          <div key={stu.id} className="rounded-2xl border border-[#DFD2BA] bg-[#F4ECE0]/50 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl font-bold text-[#3D2314]">{stu.fullName}</h2>
                <p className="text-xs font-mono-tabular text-[#6D4422]">
                  {stu.idNumber} · {stu.department}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadPng(stu)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#5C1616] text-[#FAF6EE] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'PNG መታወቂያ አውርድ', 'Download PNG ID Card')}</span>
              </button>
            </div>
            <DigitalIdCard student={stu} lang={lang} mode="both" />
          </div>
        ))}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#5C1616]">
              <CalendarCheck className="w-4 h-4" />
              <span>{pickText(lang, 'የመገኘት ታሪክ', 'Attendance History')}</span>
            </div>
            {data.attendance.length === 0 ? (
              <p className="text-xs text-[#6D4422]">No attendance records yet.</p>
            ) : (
              <div className="divide-y divide-[#DFD2BA] text-xs">
                {data.attendance.map((a) => (
                  <div key={a.id} className="py-2 flex justify-between">
                    <span className="font-mono-tabular">{a.date}</span>
                    <span>{a.sessionLabel}</span>
                    <span className="font-mono-tabular text-[#5C1616] uppercase">{a.method}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#5C1616]">
              <BookOpen className="w-4 h-4" />
              <span>{pickText(lang, 'የክፍል ትምህርቶች እና መርሐ ግብር', 'Class Schedule & Lessons')}</span>
            </div>
            {data.schedules.map((sch) => (
              <div key={sch.code} className="p-3 rounded-lg bg-[#F4ECE0] text-xs space-y-1">
                <div className="font-mono-tabular font-semibold text-[#5C1616]">{sch.code}</div>
                <div>{pickText(lang, sch.scheduleAm, sch.scheduleEn)}</div>
                <div className="text-[#6D4422]">{pickText(lang, sch.hallAm, sch.hallEn)}</div>
              </div>
            ))}
            {data.lessons.map((les) => (
              <div key={les.id} className="pt-2 border-t border-[#DFD2BA] text-xs space-y-1">
                <div className="font-semibold text-[#3D2314]">{pickText(lang, les.titleAm, les.titleEn)}</div>
                <p className="text-[#6D4422]">{les.contentUrlOrBody}</p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
