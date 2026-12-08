import React from 'react';

export function HaregDivider({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-4 py-2 ${className}`} aria-hidden="true">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#C5933A]/60 to-[#C5933A]" />
      <svg width="36" height="24" viewBox="0 0 36 24" fill="none" className="text-[#5C1616] shrink-0">
        <path
          d="M18 2V22M8 12H28M14 5L18 2L22 5M14 19L18 22L22 19M11 9L8 12L11 15M25 9L28 12L25 15"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="18" cy="12" r="2.2" fill="#C5933A" />
      </svg>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#C5933A]/60 to-[#C5933A]" />
    </div>
  );
}
