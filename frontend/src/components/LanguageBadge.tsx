import clsx from 'clsx';

// ISO-коды языков для аккуратных плиток.
// Флаги-эмодзи на Windows не отображаются (показываются как «GB», «DE»),
// поэтому используем стилизованные плитки с кодом языка.
const LANGUAGE_CODES: Record<string, string> = {
  Английский: 'EN',
  Немецкий: 'DE',
  Французский: 'FR',
  Испанский: 'ES',
  Итальянский: 'IT',
  Китайский: 'ZH',
  Японский: 'JA',
  Корейский: 'KO',
  Португальский: 'PT',
  Арабский: 'AR',
  Турецкий: 'TR',
  Польский: 'PL',
};

// Плоские цвета — по одному на язык, чтобы карточки различались
const LANGUAGE_TONES: Record<string, string> = {
  Английский: 'bg-brand-600',
  Немецкий: 'bg-ink-600',
  Французский: 'bg-rose-500',
  Испанский: 'bg-amber-500',
  Итальянский: 'bg-emerald-500',
  Китайский: 'bg-red-500',
  Японский: 'bg-pink-500',
  Корейский: 'bg-sky-500',
};

export default function LanguageBadge({
  language,
  size = 'md',
}: {
  language: string;
  size?: 'sm' | 'md';
}) {
  const code = LANGUAGE_CODES[language] ?? language.slice(0, 2).toUpperCase();
  const tone = LANGUAGE_TONES[language] ?? 'bg-ink-500';

  return (
    <span
      className={clsx(
        'inline-flex items-center justify-center rounded font-semibold text-white',
        tone,
        size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-[11px]'
      )}
      aria-label={language}
      title={language}
    >
      {code}
    </span>
  );
}
