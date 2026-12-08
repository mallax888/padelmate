// BOOK. PLAY. CONNECT. — one line, with CONNECT. in lime (or the given accent where lime would not show, e.g. a
// lime or white poster). The same everywhere the slogan appears.
export default function Slogan({ accent = '#d4f53c' }: { accent?: string }) {
  return <>BOOK. PLAY. <span style={{ color: accent }}>CONNECT.</span></>
}
