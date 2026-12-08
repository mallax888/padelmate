'use client'
// "Live chat" as a plain link in the front page footer (the floating chat bubble is hidden on this page).
export default function ChatLink({ className }: { className?: string }) {
  return <button type="button" className={className} data-testid="landing-chat" onClick={() => (window as any).Tawk_API?.toggle?.()}>Live chat</button>
}
