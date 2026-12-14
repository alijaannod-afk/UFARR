import { useState } from 'react';
import { ClipboardCheck, LogOut, Menu, User, X } from 'lucide-react';

export type AppView = 'dashboard' | 'practice' | 'exam' | 'mistakes' | 'notes';

interface TopBarProps {
  activeView: AppView;
  activeMistakesCount: number;
  displayName: string;
  onNavigate: (view: AppView) => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'dashboard', label: 'Վահանակ' },
  { id: 'practice', label: 'Գլուխներ' },
  { id: 'exam', label: 'Քննություն' },
  { id: 'mistakes', label: 'Սխալներ' },
  { id: 'notes', label: 'Կոնսպեկտներ' },
];

export function TopBar({
  activeView,
  activeMistakesCount,
  displayName,
  onNavigate,
  onLogout,
}: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (view: AppView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };

  const handleLogoutClick = () => {
    setMobileMenuOpen(false);
    onLogout();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1640px] items-center justify-between gap-3 px-4 sm:px-6 lg:gap-6 lg:px-8">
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
          <span className="font-editorial text-lg font-bold tracking-tight text-ufar-navy sm:text-xl whitespace-nowrap">
            UFAR
          </span>
        </button>

        {/* Zone 2: Desktop Single-Row Navigation */}
        <nav
          aria-label="Հիմնական նավիգացիա"
          className="hidden md:flex items-center gap-4 lg:gap-7"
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
                    ? 'text-ufar-navy font-semibold'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2.5px] bg-ufar-crimson"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick-Start CTA + Account Info & Switch/Logout */}
        <div className="flex shrink-0 items-center gap-2 lg:gap-3">
          <button
            type="button"
            onClick={() => handleNavClick(activeView === 'exam' ? 'practice' : 'exam')}
            className="hidden xl:inline-flex min-h-10 items-center gap-2 rounded-lg bg-ufar-crimson px-3.5 text-xs font-semibold text-white transition-colors hover:bg-ufar-crimson-hover whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{activeView === 'exam' ? 'Գլուխ առ գլուխ' : 'Փորձնական քննություն'}</span>
          </button>

          <div className="hidden md:flex items-center gap-2 border-l border-hairline pl-3">
            <span
              title={displayName}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ufar-navy"
            >
              <User className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="max-w-[120px] truncate">{displayName}</span>
            </span>

            <button
              type="button"
              onClick={handleLogoutClick}
              title="Փոխել հաշիվը"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-ufar-navy/40 hover:text-ufar-navy whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Ելք</span>
            </button>
          </div>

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
          <div className="mb-2 flex items-center justify-between gap-3 border-b border-hairline pb-3">
            <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-ufar-navy">
              <User className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="truncate">{displayName}</span>
            </span>
            <button
              type="button"
              onClick={handleLogoutClick}
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-hairline px-3 text-xs font-medium text-ink-muted hover:border-ufar-navy/40 hover:text-ufar-navy whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Փոխել հաշիվը</span>
            </button>
          </div>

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
