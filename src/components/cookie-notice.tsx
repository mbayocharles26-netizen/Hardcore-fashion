'use client';

import { useEffect, useState } from 'react';

const CONSENT_COOKIE = 'hf_cookie_consent';
const SESSION_COOKIE = 'hf_consent_session';

export function CookieNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(!document.cookie.split('; ').some((cookie) => cookie.startsWith(`${CONSENT_COOKIE}=`)));
  }, []);

  async function choose(value: 'accepted' | 'rejected') {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    const sessionId = document.cookie.split('; ').find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))?.split('=')[1]
      || window.crypto.randomUUID();
    document.cookie = `${CONSENT_COOKIE}=${value}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
    document.cookie = `${SESSION_COOKIE}=${sessionId}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
    setVisible(false);
    try {
      await fetch('/api/consent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choice: value, sessionId }),
      });
    } catch (error) {
      console.error('Cookie preference could not be logged.', error);
    }
  }

  if (!visible) return null;
  return (
    <aside aria-label="Cookie notice" className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-3xl border border-line bg-white p-5 shadow-2xl sm:inset-x-6 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-xl">
          <h2 className="font-semibold">Cookies and site storage</h2>
          <p className="mt-1 text-sm leading-relaxed text-smoke">Essential sign-in cookies and browser storage keep your account, cart and wishlist working. You can accept or reject optional cookies. We record your choice with a random browser ID, without your name, email or IP address.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" onClick={() => choose('rejected')} className="btn-line btn-sm">Reject optional</button>
          <button type="button" onClick={() => choose('accepted')} className="btn btn-sm">Accept cookies</button>
        </div>
      </div>
    </aside>
  );
}
