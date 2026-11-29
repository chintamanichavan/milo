export interface Fix {
  lat: number;
  lon: number;
  t: number;
}

/** what a Tracker needs to carry on after a reload */
export interface TrackState {
  fixes: Fix[];
  kind: 'run' | 'walk';
  distanceKm: number;
  runKm: number;
  walkKm: number;
  runSec: number;
  walkSec: number;
}

export interface TrackSummary {
  distanceKm: number;
  path: [number, number, number][];
  /** seconds per km, by segment kind */
  runPace: number;
  walkPace: number;
}

const R = 6371;

export function haversineKm(a: Fix, b: Fix): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** a fix less sure than this, in metres, is not used */
const MAX_ACCURACY_M = 30;
/** nobody moves faster than this on foot, in metres a second: the fix is wrong */
const MAX_SPEED = 12;
/** this many wild fixes in a row means it was the earlier ones that were wrong */
const WILD_LIMIT = 3;
/** a pace older than this is no longer what you are doing */
const STALE_MS = 15_000;

/**
 * How far from the last counted point before a move counts. Noise makes a standing phone
 * wander, and adding up every wobble stretches a run, so the noisier the fix the bigger
 * the step it has to show. The numbers come from simulated tracks of a known length.
 */
const minStepM = (accuracy: number): number => Math.max(10, 2 * accuracy);

/** Follows the run, and keeps distance per segment kind so splits are honest. */
export class Tracker {
  private watch = 0;
  private fixes: Fix[] = [];
  /** the last point distance was counted to, and the last believable fix of any kind */
  private anchor: Fix | null = null;
  private last: Fix | null = null;
  /** runSec and walkSec when the anchor was set */
  private runSecAt = 0;
  private walkSecAt = 0;
  private wild = 0;
  private counting = false;
  private kind: 'run' | 'walk' = 'walk';
  distanceKm = 0;
  runKm = 0;
  walkKm = 0;
  runSec = 0;
  walkSec = 0;
  lastSpeedKmh = 0;
  /** the latest fix was too unsure to use */
  weak = false;

  start(onFix?: () => void): boolean {
    if (!navigator.geolocation) return false;
    this.watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        this.add({ lat: coords.latitude, lon: coords.longitude, t: Date.now() }, coords.accuracy);
        onFix?.();
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10_000 },
    );
    return true;
  }

  /** nothing counts until the run is under way, or while it is paused */
  go(): void {
    this.counting = true;
  }

  pause(): void {
    this.counting = false;
    this.anchor = null;
    this.last = null;
    this.wild = 0;
    this.lastSpeedKmh = 0;
  }

  add(fix: Fix, accuracy: number): void {
    this.weak = accuracy > MAX_ACCURACY_M;
    if (!this.counting || this.weak) return;
    if (!this.anchor || !this.last) return this.drop(fix);

    const sec = (fix.t - this.last.t) / 1000;
    if (haversineKm(this.last, fix) * 1000 > MAX_SPEED * Math.max(sec, 1)) {
      if (++this.wild >= WILD_LIMIT) this.drop(fix);
      return;
    }
    this.wild = 0;
    this.last = fix;

    const step = haversineKm(this.anchor, fix);
    if (step * 1000 < minStepM(accuracy)) {
      if (fix.t - this.anchor.t > STALE_MS) this.lastSpeedKmh = 0;
      return;
    }
    const hours = (fix.t - this.anchor.t) / 3_600_000;
    if (hours > 0) this.lastSpeedKmh = step / hours;
    this.distanceKm += step;
    // a step can straddle a change from walk to run; time says how much was which
    const ran = this.runSec - this.runSecAt;
    const walked = this.walkSec - this.walkSecAt;
    const share = ran + walked > 0 ? ran / (ran + walked) : this.kind === 'run' ? 1 : 0;
    this.runKm += step * share;
    this.walkKm += step * (1 - share);
    this.drop(fix);
  }

  /** measure from here on */
  private drop(fix: Fix): void {
    this.anchor = fix;
    this.last = fix;
    this.wild = 0;
    this.runSecAt = this.runSec;
    this.walkSecAt = this.walkSec;
    this.fixes.push(fix);
  }

  state(): TrackState {
    const { fixes, kind, distanceKm, runKm, walkKm, runSec, walkSec } = this;
    return { fixes, kind, distanceKm, runKm, walkKm, runSec, walkSec };
  }

  restore(saved: TrackState): void {
    Object.assign(this, saved);
    this.anchor = this.last = this.fixes.at(-1) ?? null;
    this.runSecAt = this.runSec;
    this.walkSecAt = this.walkSec;
  }

  /** the engine tells the tracker what the runner is doing */
  setKind(kind: 'run' | 'walk', elapsedDelta: number): void {
    if (this.kind === 'run') this.runSec += elapsedDelta;
    else this.walkSec += elapsedDelta;
    this.kind = kind;
  }

  tickSeconds(delta: number): void {
    if (this.kind === 'run') this.runSec += delta;
    else this.walkSec += delta;
  }

  stop(): TrackSummary {
    if (this.watch) navigator.geolocation.clearWatch(this.watch);
    this.watch = 0;
    const start = this.fixes[0]?.t ?? Date.now();
    return {
      distanceKm: this.distanceKm,
      path: this.fixes.map((f) => [
        Number(f.lat.toFixed(5)),
        Number(f.lon.toFixed(5)),
        Math.round((f.t - start) / 1000),
      ]),
      runPace: this.runKm > 0 ? this.runSec / this.runKm : 0,
      walkPace: this.walkKm > 0 ? this.walkSec / this.walkKm : 0,
    };
  }
}

export const KM_PER_MILE = 1.609_344;

export const distanceLabel = (km: number, units: 'mi' | 'km'): string =>
  units === 'km' ? `${km.toFixed(2)} km` : `${(km / KM_PER_MILE).toFixed(2)} mi`;

/** seconds per km → "9:42 /mi" */
export function paceLabel(secPerKm: number, units: 'mi' | 'km'): string {
  if (!secPerKm || !Number.isFinite(secPerKm)) return '—';
  const sec = units === 'km' ? secPerKm : secPerKm * KM_PER_MILE;
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.round(sec % 60)).padStart(2, '0')} /${units}`;
}

/** An offline route drawing: the path scaled to fit a box. */
export function routeSvg(path: [number, number, number][], size = 300): string {
  if (path.length < 2) return '';
  const lats = path.map((p) => p[0]);
  const lons = path.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const spanLat = maxLat - minLat || 1e-5;
  const spanLon = maxLon - minLon || 1e-5;
  const scale = Math.min((size - 16) / spanLon, (size * 0.6 - 16) / spanLat);
  const points = path
    .map(([lat, lon]) => `${(8 + (lon - minLon) * scale).toFixed(1)},${(size * 0.6 - 8 - (lat - minLat) * scale).toFixed(1)}`)
    .join(' ');
  return `<svg class="route-map" viewBox="0 0 ${size} ${size * 0.6}" width="100%" aria-label="route">
    <polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2.5"
      stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}
