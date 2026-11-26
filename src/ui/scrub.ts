export interface Player {
  stop: () => void;
  toggle: () => void;
  paused: () => boolean;
  /** 0–1 through the loop */
  seek: (phase: number) => void;
}

/**
 * A loop that moves: 1.6 s per rep, a tap pauses, a drag scrubs (left edge the
 * start, right edge the finish), arrows step. It stops when the host leaves the
 * page and sleeps while it is off screen. draw gets the phase, 0 to 1.
 */
export function drive(host: HTMLElement, draw: (phase: number) => void, moving = true): Player {
  const LOOP = 1600;
  let phase = 0;
  let last = performance.now();
  let paused = false;
  let visible = true;
  let raf = 0;
  let stopped = false;

  const tick = (now: number): void => {
    if (stopped) return;
    if (!host.isConnected) return stop();
    const dt = Math.min(64, now - last);
    last = now;
    if (!paused && visible && moving) {
      phase = (phase + dt / LOOP) % 1;
      draw(phase);
    }
    raf = requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
  });
  io.observe(host);

  let downX: number | null = null;
  let moved = false;
  host.addEventListener('pointerdown', (ev) => {
    downX = ev.clientX;
    moved = false;
    host.setPointerCapture?.(ev.pointerId);
  });
  host.addEventListener('pointermove', (ev) => {
    if (downX === null) return;
    const dx = ev.clientX - downX;
    if (Math.abs(dx) > 6) moved = true;
    if (!moved) return;
    paused = true;
    host.classList.add('paused');
    const rect = host.getBoundingClientRect();
    phase = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width))) * 0.5;
    draw(phase);
  });
  host.addEventListener('pointerup', () => {
    if (downX === null) return;
    if (!moved) toggle();
    downX = null;
  });
  host.addEventListener('pointercancel', () => (downX = null));
  host.addEventListener('keydown', (ev) => {
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      toggle();
    } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      paused = true;
      host.classList.add('paused');
      const from = phase > 0.5 ? 1 - phase : phase;
      phase = Math.max(0, Math.min(0.5, from + (ev.key === 'ArrowRight' ? 0.05 : -0.05)));
      draw(phase);
    }
  });

  function toggle(): void {
    paused = !paused;
    host.classList.toggle('paused', paused);
    last = performance.now();
  }
  function stop(): void {
    stopped = true;
    cancelAnimationFrame(raf);
    io.disconnect();
  }
  raf = requestAnimationFrame(tick);
  return {
    stop,
    toggle,
    paused: () => paused,
    seek: (p: number) => {
      phase = ((p % 1) + 1) % 1;
      draw(phase);
    },
  };
}
