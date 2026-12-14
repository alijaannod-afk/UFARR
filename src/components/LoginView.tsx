import { useState, type FormEvent } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';

interface LoginViewProps {
  initialError?: string | null;
  onLogin: (username: string) => Promise<void>;
}

export function LoginView({ initialError = null, onLogin }: LoginViewProps) {
  const [nameInput, setNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const trimmed = nameInput.trim();
    if (trimmed.length < 2) {
      setError('Խնդրում ենք մուտքագրել առնվազն 2 նիշից բաղկացած անուն։');
      return;
    }
    if (trimmed.length > 60) {
      setError('Անունը չի կարող գերազանցել 60 նիշը։');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onLogin(trimmed);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Մուտք գործել չհաջողվեց։ Խնդրում ենք կրկին փորձել։',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12 text-ink">
      <main className="w-full max-w-md rounded-xl border border-hairline bg-surface p-8 sm:p-10">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-block h-6 w-1 rounded-xs bg-ufar-crimson"
          />
          <span className="font-editorial text-xl font-bold tracking-tight text-ufar-navy">
            UFAR
          </span>
        </div>

        <h1 className="mt-6 font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
          Հասարակագիտություն
        </h1>
        <p className="mt-2 text-sm leading-6 text-ink-muted">
          Մուտքագրեք Ձեր անունը՝ պահպանված առաջադիմությունը բացելու կամ նոր հաշիվ սկսելու
          համար։
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold text-ufar-navy"
            >
              Ձեր անունը
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="name"
              autoFocus
              maxLength={60}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Օրինակ՝ Անի"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'login-username-error' : undefined}
              disabled={submitting}
              className="mt-2 block min-h-12 w-full rounded-lg border border-hairline bg-canvas px-4 text-sm text-ink placeholder:text-ink-muted/70 transition-colors focus:border-ufar-navy focus:bg-surface focus:outline-none disabled:opacity-60"
            />
            {error && (
              <p
                id="login-username-error"
                role="alert"
                className="mt-2 text-xs font-medium text-ufar-crimson"
              >
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-ufar-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ufar-navy-hover disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Բեռնվում է...</span>
              </>
            ) : (
              <>
                <span>Մուտք գործել</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </main>
    </div>
  );
}
