import localFont from 'next/font/local'

// The app's two fonts, kept inside the app (no download from Google Fonts at build time, so a Google hiccup can't stop
// an update going live). Both are variable fonts: one file covers every weight. Open Font License, see the .txt files.
export const inter = localFont({ src: './Inter.woff2', weight: '100 900', variable: '--font-body', display: 'swap' })
export const manrope = localFont({ src: './Manrope.woff2', weight: '200 800', variable: '--font-display', display: 'swap' })
