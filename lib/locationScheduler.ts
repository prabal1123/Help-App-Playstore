import { trackOnce } from './locationTracker';

const NORMAL_INTERVAL_MS_FALLBACK = 10 * 60 * 1000;

let timerId: ReturnType<typeof setTimeout> | null = null;
let running = false;

export function startLocationTracking(userId: string) {
  if (running) return;
  running = true;

  const loop = async () => {
    if (!running) return;
    const result = await trackOnce(userId);
    const interval = result?.nextIntervalMs ?? NORMAL_INTERVAL_MS_FALLBACK;
    timerId = setTimeout(loop, interval);
  };

  loop();
}

export function stopLocationTracking() {
  running = false;
  if (timerId) clearTimeout(timerId);
  timerId = null;
}