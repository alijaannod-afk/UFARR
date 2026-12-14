import { useState } from 'react';
import { ClipboardCheck, Menu, X } from 'lucide-react';

export type AppView = 'dashboard' | 'practice' | 'exam' | 'mistakes' | 'notes';

interface TopBarProps {
  activeView: AppView;
  activeMistakesCount: number;
  onNavigate: (view: AppView) => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'dashboard', label: 'Վահանակ' },
  { id: 'practice', label: 'Գլուխներ' },
  { id: 'exam', label: 'Քննություն' },
  { id: 'mistakes', label: 'Սխալներ' },
  { id: 'notes', label: 'Կոնսպեկտներ' },
];

export function TopBar({ activeView, activeMistakesCount, onNavigate }: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (view: AppView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:gap-8 lg:px-10">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex shrink-0 items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ufar-navy"
        >
          <span
            aria-hidden="true"
            className="inline-block h-5 w-1 rounded-xs bg-ufar-crimson"
          />
          <span className="font-editorial text-base font-bold tracking-tight text-ufar-navy sm:text-lg whitespace-nowrap">
            UFAR Հասարակագիտություն
          </span>
        </button>

        {/* Zone 2: Desktop Single-Row Navigation */}
        <nav
          aria-label="Հիմնական նավիգացիա"
          className="hidden md:flex items-center gap-6 lg:gap-8"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`relative flex h-16 items-center gap-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'text-ufar-navy'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'mistakes' && activeMistakesCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-ufar-crimson tabular-nums">
                    ({activeMistakesCount})
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-ufar-crimson"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Quick-Start CTA */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => handleNavClick(activeView === 'exam' ? 'practice' : 'exam')}
            className="hidden md:inline-flex min-h-10 items-center gap-2 rounded-md bg-ufar-navy px-4 text-xs font-semibold text-white transition-colors hover:bg-ufar-navy-hover whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            <span>{activeView === 'exam' ? 'Գլուխ առ գլուխ' : 'Փորձնական քննություն'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Փակել մենյուն' : 'Բացել մենյուն'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-hairline text-ufar-navy md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="border-t border-hairline bg-surface px-4 pb-4 pt-2 md:hidden">
          <nav aria-label="Բջջային նավիգացիա" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNavClick(item.id)}
                  className={`flex min-h-11 items-center justify-between rounded-md px-3 text-left text-sm font-medium ${
                    isActive
                      ? 'bg-ufar-navy text-white'
                      : 'text-ink hover:bg-canvas'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'mistakes' && activeMistakesCount > 0 && (
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isActive ? 'text-white' : 'text-ufar-crimson'
                      }`}
                    >
                      {activeMistakesCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
