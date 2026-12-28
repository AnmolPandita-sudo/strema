export default function Loading() {
  return (
    <div
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-[100] flex flex-col justify-between bg-[#04060a]/85 backdrop-blur-md"
    >
      {/* Top cinema hairline */}
      <div className="h-[2px] w-full overflow-hidden bg-white/[0.06]">
        <div className="loading-bar h-full w-2/5 bg-gradient-to-r from-transparent via-[#e50914] to-white/85 shadow-[0_0_14px_rgba(229,9,20,0.85)]" />
      </div>

      {/* Subtle ambient glow behind the dimming frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none mx-auto h-56 w-[min(680px,90vw)] rounded-full bg-[radial-gradient(circle,rgba(229,9,20,0.16),transparent_70%)] blur-2xl"
      />

      {/* Bottom hairline */}
      <div className="h-px w-full bg-gradient-to-r from-transparent via-white/10 to-transparent" />
    </div>
  );
}