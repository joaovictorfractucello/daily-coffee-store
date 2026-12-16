import confetti from "canvas-confetti";

// Verdes da confirmação, dourado e laranja.
const COLORS = ["#22c55e", "#16a34a", "#facc15", "#fb923c"];

// Um estouro curto de confete, saindo do centro do elemento. Devolve a função que cancela.
export function celebrate(source: HTMLElement | null): () => void {
  const timer = setTimeout(() => {
    if (!source) return;
    const { left, top, width, height } = source.getBoundingClientRect();
    confetti({
      colors: COLORS,
      particleCount: 26,
      spread: 360,
      startVelocity: 12,
      gravity: 0.7,
      ticks: 60,
      scalar: 0.75,
      origin: {
        x: (left + width / 2) / window.innerWidth,
        y: (top + height / 2) / window.innerHeight,
      },
      zIndex: 100,
      disableForReducedMotion: true,
    });
  }, 300);

  return () => {
    clearTimeout(timer);
    confetti.reset();
  };
}
