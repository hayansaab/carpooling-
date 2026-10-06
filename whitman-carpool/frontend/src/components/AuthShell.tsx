import { ReactNode, useEffect, useState } from 'react';
import RoadScene from './RoadScene';
import { Wordmark } from './ui';

// The car rolls in once per page load, not every time someone switches
// between sign in, register, and password reset.
let entranceShown = false;

interface AuthShellProps {
  /** Car drives only while a real request is in flight. */
  driving: boolean;
  /** Announced politely and shown under the road, e.g. "Signing you in…" */
  status?: string | null;
  children: ReactNode;
}

export default function AuthShell({ driving, status, children }: AuthShellProps) {
  const [entrance] = useState(() => !entranceShown);
  useEffect(() => {
    entranceShown = true;
  }, []);

  return (
    <div className="min-h-screen bg-whitman-cream lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="flex flex-col bg-whitman-blue px-4 pt-5 text-white sm:px-8 lg:min-h-screen lg:px-12 lg:pt-10">
        <Wordmark tone="light" />

        <div className="mt-auto hidden max-w-md pb-10 lg:block">
          <p className="text-title text-white">Share the drive.</p>
          <p className="mt-3 text-lg leading-relaxed text-primary-100">
            Find a seat or offer one to Pasco, Seattle, Portland, or home for break. Only Whitman
            students can sign up.
          </p>
        </div>

        <div className="-mx-4 mt-4 bg-[#001a3a] sm:-mx-8 lg:-mx-12 lg:mt-0">
          <div className="overflow-hidden bg-whitman-blue">
            <RoadScene driving={driving} entrance={entrance} />
          </div>
          {/* The road continues under the car; status text sits on it. */}
          <p
            aria-live="polite"
            className="flex h-10 items-center justify-center text-sm font-semibold text-white/90"
          >
            {status ?? ''}
          </p>
        </div>
      </aside>

      <main className="flex justify-center px-4 py-8 sm:px-8 sm:py-12 lg:items-center">
        <div className="route-enter w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
