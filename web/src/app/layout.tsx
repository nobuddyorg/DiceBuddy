import type { Viewport } from 'next';

import './globals.css';
import { PowerTools } from '@/components/palette/PowerTools';
import { AppShell } from '@/components/shell/AppShell';
import { I18nProvider } from '@/i18n/I18nProvider';
import { appearanceInitScript } from '@/lib/appearance';
import { bootScript } from '@/lib/boot';
import { AppStateProvider } from '@/state/AppState';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

// Hand-written head tags, not Next's `metadata` export, so the static export carries exactly these.
const THEME_COLORS = [
  { media: '(prefers-color-scheme: light)', color: '#fafafa' },
  { media: '(prefers-color-scheme: dark)', color: '#09090b' },
];

// Inline and blocking on purpose: anything deferred runs after first paint, the flash this prevents.
// It sets light/dark, palette, accent, grain, motion and a world skin (with its fonts) from what localStorage holds
// (lib/appearance.ts).
const THEME_INIT_SCRIPT = appearanceInitScript(basePath);

// Same pre-paint trick for `<html lang>`, kept in lockstep with I18nProvider's pickLanguage: stored, browser, else English.
const LANG_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('lang');var l=(s==='de'||s==='en')?s:(navigator.language||'').split('-')[0];document.documentElement.lang=(l==='de'||l==='en')?l:'en';}catch(e){}})();`;

// The page is prerendered in English with nothing saved yet. Until the app has its language and the device's saved data
// (AppShell), the content is not shown, so it opens as it will stay rather than in English and then changing. Should
// the app never get there (a script failed to load), the content shows after a moment all the same.
const BOOT_SCRIPT = bootScript();

// The stream overlay is painted on nothing (globals.css `html[data-overlay]`), from the first frame: OBS shows every frame.
const OVERLAY_INIT_SCRIPT = `if(/\\/overlay\\/?$/.test(location.pathname))document.documentElement.setAttribute('data-overlay','');`;

// GitHub Pages sends no headers, so no frame-ancestors; this breaks out of a clickjacking frame instead.
const FRAMEBUST_SCRIPT = `if(window.top!==window.self){window.top.location=window.self.location;}`;

// 'unsafe-inline' is unavoidable with no server to hand out nonces; every origin is still 'self'.
const CONTENT_SECURITY_POLICY = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline'`,
  `style-src 'self' 'unsafe-inline'`,
  // blob: and data: are the session card and QR codes, drawn on the device.
  `img-src 'self' blob: data:`,
  `media-src 'self' blob: mediastream:`,
  `connect-src 'self'`,
  `font-src 'self'`,
  `worker-src 'self'`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
].join('; ');

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      // The pre-paint scripts write data-theme, data-palette, data-accent, data-intro, data-booting and lang before React
      // sees them, so server and client markup differ.
      suppressHydrationWarning
    >
      <head>
        <title>DiceBuddy</title>
        {/* I18nProvider updates this via a `meta[name="description"]` selector that must keep matching. */}
        <meta
          name="description"
          content="A dice roller with built-in statistics: how likely was that roll, how lucky was the evening, is my die loaded. Offline, no account."
        />
        <meta property="og:title" content="DiceBuddy" />
        <meta
          property="og:description"
          content="Roll dice and see how likely the result was. Offline, no account, no tracking."
        />
        <meta property="og:image" content={`${basePath}/preview.png`} />
        <link rel="manifest" href={`${basePath}/site.webmanifest`} />
        <link rel="icon" href={`${basePath}/favicon.ico`} sizes="32x32" />
        <link rel="icon" href={`${basePath}/logo.svg`} type="image/svg+xml" />
        <link
          rel="apple-touch-icon"
          href={`${basePath}/apple-touch-icon.png`}
        />
        {THEME_COLORS.map(({ media, color }) => (
          <meta key={media} name="theme-color" content={color} media={media} />
        ))}
        <meta
          httpEquiv="Content-Security-Policy"
          content={CONTENT_SECURITY_POLICY}
        />
        <meta name="referrer" content="strict-origin-when-cross-origin" />
        <script dangerouslySetInnerHTML={{ __html: FRAMEBUST_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: OVERLAY_INIT_SCRIPT }} />
      </head>
      <body className="antialiased">
        <I18nProvider>
          <AppStateProvider>
            <PowerTools>
              <AppShell>{children}</AppShell>
            </PowerTools>
          </AppStateProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
