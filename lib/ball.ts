// The one PadelMate ball (mockup option 3): lime, two curved seams across the top and bottom, thick white lines. Shared by the React
// ball (components/ui/BrandMark.tsx), the poster and the picture the emails use (public/brand/ball-*.png).
export const BALL = {
  stops: [[0, '#eeff8a'], [0.55, '#d4f53c'], [1, '#a3c41a']] as [number, string][],
  seams: ['M-2 14 C 26 30, 26 70, -2 86', 'M102 14 C 74 30, 74 70, 102 86'],
  tilt: 90,       // seams across the top and bottom
  seam: 7.5,       // line width at normal sizes (of a 100-wide ball)
  seamSmall: 9,    // a little thicker when the ball is tiny, so the lines don't vanish
  tick: 'M30 52 L44 65 L70 36',
}

// The same ball as an SVG string, for HTML built by hand.
export function ballSvg(size: number, id = 'b'): string {
  const small = size < 30
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true" style="flex-shrink:0"><defs><radialGradient id="${id}g" cx="35%" cy="30%" r="75%">${BALL.stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</radialGradient><clipPath id="${id}c"><circle cx="50" cy="50" r="47"/></clipPath></defs><circle cx="50" cy="50" r="47" fill="url(#${id}g)"/><g clip-path="url(#${id}c)" fill="none" stroke="#fff" stroke-width="${small ? BALL.seamSmall : BALL.seam}" stroke-linecap="round" transform="rotate(${BALL.tilt} 50 50)">${BALL.seams.map(d => `<path d="${d}"/>`).join('')}</g>${small ? '' : '<ellipse cx="36" cy="26" rx="12" ry="7" fill="#fff" opacity="0.25" transform="rotate(-25 36 26)"/>'}</svg>`
}
