import type { Metadata, Viewport } from "next";
import { Fraunces, Geist } from "next/font/google";
import "./globals.css";
import { OG_BASE, SITE, SITE_URL } from "@/lib/site";

// The display face: a soft, high-contrast serif with an optical-size axis, set tight and in capitals for
// headings and in small capitals for labels. Its Vietnamese and extended Latin cuts are there for artists'
// names and titles, which come from Spotify in whatever language they were written.
const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin", "latin-ext", "vietnamese"],
  axes: ["opsz", "SOFT", "WONK"],
  display: "swap",
});

const body = Geist({
  variable: "--font-body",
  subsets: ["latin", "latin-ext", "vietnamese"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE.title, template: `%s — ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: ["music", "albums", "songs", "record shop", "Spotify", "compact disc"],
  alternates: { canonical: "/" },
  openGraph: { ...OG_BASE, type: "website", title: SITE.title, description: SITE.description, url: "/" },
  twitter: { card: "summary_large_image", title: SITE.title, description: SITE.description },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The page runs under the notch and the home indicator; the header and the player keep clear of them themselves.
  viewportFit: "cover",
  themeColor: "#f2f2f2",
};

// Without scripts there is no first load to play: what it would have written in is simply shown, the header has
// its links from the start (and no Index, which needs a script to open), and the disc in front is drawn flat.
// The button hanging from a rule of a ruled frame (components/detail/ruled.ts) is left out: it plays through a
// script, and it is a script that keeps a line on its rule from standing under it. An album's list of tracks is
// left out where it stands, since a script asks for them: its page writes them plainly after everything else
// (components/detail/PlainTracks.tsx).
//
// The first line un-hides what carries the `hidden` attribute, which Tailwind's base layer keeps hidden with
// `!important`. Among important declarations an earlier layer wins, so these are written into `theme`, the first
// of Tailwind's layers. What it un-hides is the page itself: the experience is inside a Suspense boundary
// (app/(store)/layout.tsx), and React sends what such a boundary holds as a hidden block for a script to place.
// The header's links keep their room unseen while its word is up, as it is when there is no script to take it
// down: the next line shows them. The account goes too: only a script can ask whether the visitor is logged in.
const NO_SCRIPT = [
  `@layer theme{div[hidden][id^="S:"]{display:block!important}.nav_item:is([data-nav-item="word"],[data-nav-item="index"],[data-nav-item="account"]){display:none!important}}`,
  `.nav .nav_item[data-nav-item="shelf"]{visibility:visible!important}`,
  `.experience[data-intro="pending"] :is([data-split],[data-line],[data-rule],[data-pop],[data-fade],[data-ruled-rule],[data-ruled-line]){visibility:visible!important}`,
  `.ruled_button{display:none!important}`,
  `.release-tracks[data-pending]{display:none!important}`,
  `.nav .nav_container{visibility:visible!important}`,
  `.preloader{display:none!important}`,
  `.fallback-disc{display:block!important}`,
].join("");

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <head>
        <noscript>
          <style dangerouslySetInnerHTML={{ __html: NO_SCRIPT }} />
        </noscript>
      </head>
      <body>{children}</body>
    </html>
  );
}
