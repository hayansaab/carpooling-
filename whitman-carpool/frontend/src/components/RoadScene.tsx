import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface RoadSceneProps {
  /** True while real work (sign-in, session check) is in progress: the car speeds up. */
  driving: boolean;
  /** Roll the car in from the left once when the scene first mounts. */
  entrance?: boolean;
  /** Cycle the sky between day and night, with the sun and moon arcing across. */
  dayNight?: boolean;
  className?: string;
}

// Time to reach full speed and to coast back to a stop.
const ACCELERATE_MS = 1100;
const BRAKE_MS = 420;
// How far the car surges forward at full speed (SVG units).
const SURGE = 26;
// Idle cruising speed as a fraction of full speed. The car never stops.
const CRUISE = 0.35;
// Width of one pass of the campus scenery before it repeats (SVG units).
const SCENERY_W = 1300;

const speedAt = (p: number) => CRUISE + (1 - CRUISE) * p * p;

// One full day: the sun crosses in the first half, the moon in the second.
const DAY_CYCLE_MS = 48000;
// The road's horizon and how high the sun and moon climb above it (SVG units).
const HORIZON_Y = 96;
const ARC_HEIGHT = 146;
// Top of the scene; the sky fades into the navy panel above it.
const SKY_TOP = -80;
const NAVY = '#002855';
const SKY_NIGHT = '#0A3264';
const SKY_DUSK = '#E3895C';
const SKY_DAY = '#78AEE3';
const STARS = [
  [-120, -44], [-60, -8], [-10, -62], [30, -20], [70, -48], [118, 2], [160, -66], [205, -30],
  [250, -52], [292, -6], [338, -70], [380, -24], [430, -56], [480, -14], [530, -40],
];

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    return Math.round(ca + (cb - ca) * t);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** Sky color at the horizon for a sun altitude from 0 (on the horizon) to 1 (overhead). */
function horizonColor(alt: number) {
  if (alt <= 0) return SKY_NIGHT;
  if (alt < 0.15) return mix(SKY_NIGHT, SKY_DUSK, alt / 0.15);
  return mix(SKY_DUSK, SKY_DAY, Math.min(1, (alt - 0.15) / 0.3));
}

/**
 * A small car cruising past Whitman (Styx, Memorial, Hunter and its fountain,
 * and trees) with the Blue Mountains drifting by behind. The car is always moving; while
 * `driving`, the wheels, lane markings, and scenery speed up together and the
 * car surges forward, then it eases back to cruising speed.
 *
 * Every animation runs through the Web Animations API on transform only, so
 * it never blocks clicks or navigation and can reverse mid-way.
 */
export default function RoadScene({ driving, entrance = false, dayNight = false, className = '' }: RoadSceneProps) {
  const reducedMotion = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const dashesRef = useRef<SVGGElement>(null);
  const sceneryRef = useRef<SVGGElement>(null);
  const mountainsRef = useRef<SVGGElement>(null);
  const farMountainsRef = useRef<SVGGElement>(null);
  const surgeRef = useRef<SVGGElement>(null);
  const skyMidRef = useRef<SVGStopElement>(null);
  const skyLowRef = useRef<SVGStopElement>(null);
  const sunRef = useRef<SVGGElement>(null);
  const moonRef = useRef<SVGGElement>(null);
  const starsRef = useRef<SVGGElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const wheelRefs = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];

  const loops = useRef<Animation[]>([]);
  const progress = useRef(0); // 0 = parked, 1 = full speed
  const frame = useRef<number>();

  // Build the looping animations once, at the current speed.
  useEffect(() => {
    if (reducedMotion) return;
    const made: Animation[] = [];
    // Scenery moves a little slower than the road, the mountains much slower.
    if (sceneryRef.current) {
      made.push(
        sceneryRef.current.animate(
          [{ transform: 'translateX(0)' }, { transform: `translateX(-${SCENERY_W}px)` }],
          { duration: 9750, iterations: Infinity }
        )
      );
    }
    [
      [mountainsRef.current, 16000],
      [farMountainsRef.current, 30000],
    ].forEach(([el, duration]) => {
      if (el) {
        made.push(
          (el as SVGGElement).animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-400px)' }], {
            duration: duration as number,
            iterations: Infinity,
          })
        );
      }
    });
    const dashes = dashesRef.current;
    if (dashes) {
      made.push(
        dashes.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-48px)' }], {
          duration: 220,
          iterations: Infinity,
        })
      );
    }
    for (const ref of wheelRefs) {
      if (ref.current) {
        made.push(
          ref.current.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
            duration: 260,
            iterations: Infinity,
          })
        );
      }
    }
    if (bodyRef.current) {
      made.push(
        bodyRef.current.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-1.4px)' }], {
          duration: 170,
          iterations: Infinity,
          direction: 'alternate',
          easing: 'ease-in-out',
        })
      );
    }
    made.forEach((a) => (a.playbackRate = speedAt(progress.current)));
    loops.current = made;

    // Wheels roll during the entrance so the car isn't sliding in.
    if (entrance) {
      for (const ref of wheelRefs) {
        ref.current?.animate([{ transform: 'rotate(-900deg)' }, { transform: 'rotate(0deg)' }], {
          duration: 900,
          easing: 'cubic-bezier(0.15, 0.75, 0.25, 1)',
        });
      }
    }

    return () => {
      made.forEach((a) => a.cancel());
      loops.current = [];
    };
    // wheelRefs are stable refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, entrance]);

  // Ease the shared speed toward the target whenever `driving` changes.
  useEffect(() => {
    if (reducedMotion) return;
    const target = driving ? 1 : 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const step = dt / (target > progress.current ? ACCELERATE_MS : BRAKE_MS);
      progress.current =
        target > progress.current
          ? Math.min(1, progress.current + step)
          : Math.max(0, progress.current - step);

      const p = progress.current;
      // Ease-in for speed (slow start, quick finish) and ease-out for the surge.
      const speed = speedAt(p);
      const surge = 1 - Math.pow(1 - p, 3);
      loops.current.forEach((a) => (a.playbackRate = speed));
      surgeRef.current?.setAttribute('transform', `translate(${(surge * SURGE).toFixed(2)} 0)`);

      if (progress.current !== target) {
        frame.current = requestAnimationFrame(tick);
      }
    };

    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [driving, reducedMotion]);

  // Day and night: the sun, then the moon, rise at one edge of the visible
  // scene and set at the other in a half-ellipse; the sky follows the sun.
  useEffect(() => {
    const svg = svgRef.current;
    if (!dayNight || !svg) return;
    let halfWidth = 200;
    let raf = 0;
    const start = performance.now() - DAY_CYCLE_MS * 0.06;

    const paint = (now: number) => {
      // With reduced motion, hold a still night with the moon overhead.
      const t = reducedMotion ? 0.75 : ((now - start) % DAY_CYCLE_MS) / DAY_CYCLE_MS;
      const isDay = t < 0.5;
      const angle = Math.PI * (isDay ? t * 2 : t * 2 - 1);
      const alt = Math.sin(angle);
      const x = 200 - halfWidth * Math.cos(angle);
      const y = HORIZON_Y - ARC_HEIGHT * alt;
      const hidden = 'translate(0 400)';
      sunRef.current?.setAttribute('transform', isDay ? `translate(${x.toFixed(1)} ${y.toFixed(1)})` : hidden);
      moonRef.current?.setAttribute('transform', isDay ? hidden : `translate(${x.toFixed(1)} ${y.toFixed(1)})`);

      const low = horizonColor(isDay ? alt : 0);
      skyLowRef.current?.setAttribute('stop-color', low);
      skyMidRef.current?.setAttribute('stop-color', isDay ? mix(NAVY, low, Math.min(1, alt / 0.3) * 0.85) : NAVY);
      starsRef.current?.setAttribute('opacity', isDay ? '0' : Math.min(1, alt * 3).toFixed(2));

      if (!reducedMotion) raf = requestAnimationFrame(paint);
    };

    // The scene is wider than its viewBox on wide screens; arc across what's visible.
    const measure = () => {
      const r = svg.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const scale = Math.min(r.width / 400, r.height / (HORIZON_Y + 36 - SKY_TOP));
      halfWidth = r.width / scale / 2;
      if (reducedMotion) paint(performance.now());
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    if (!reducedMotion) raf = requestAnimationFrame(paint);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [dayNight, reducedMotion]);

  const wheelStyle = { transformBox: 'fill-box', transformOrigin: 'center' } as const;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 ${SKY_TOP} 400 ${HORIZON_Y + 36 - SKY_TOP}`}
      preserveAspectRatio="xMidYMax meet"
      overflow="visible"
      className={`block h-[180px] w-full sm:h-[220px] lg:h-[288px] ${driving && !reducedMotion ? 'is-driving' : ''} ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      {dayNight && (
        <>
          <defs>
            <linearGradient id="road-scene-sky" gradientUnits="userSpaceOnUse" x1="0" y1={SKY_TOP} x2="0" y2={HORIZON_Y}>
              <stop offset="0" stopColor={NAVY} />
              <stop ref={skyMidRef} offset="0.45" stopColor={NAVY} />
              <stop ref={skyLowRef} offset="1" stopColor={SKY_NIGHT} />
            </linearGradient>
          </defs>
          <rect x="-1000" y="-400" width="2400" height={HORIZON_Y + 400} fill="url(#road-scene-sky)" />
          <g ref={starsRef} opacity="0" fill="#FFFFFF">
            {STARS.map(([sx, sy], i) => (
              <circle key={i} cx={sx} cy={sy} r={i % 3 === 0 ? 1.1 : 0.7} />
            ))}
          </g>
          <g ref={sunRef} transform="translate(0 400)">
            <circle r="20" fill="#FFD86B" opacity="0.22" />
            <circle r="11" fill="#FFD86B" />
          </g>
          <g ref={moonRef} transform="translate(0 400)">
            <circle r="15" fill="#F4F1E4" opacity="0.12" />
            <circle r="9" fill="#F4F1E4" />
            <circle cx="-3" cy="-2" r="2" fill="#DAD5C2" />
            <circle cx="3" cy="3" r="1.4" fill="#DAD5C2" />
            <circle cx="2.5" cy="-4" r="1" fill="#DAD5C2" />
          </g>
        </>
      )}

      {/* Blue Mountains: a hazy far range and a nearer ridge, tiled so wide screens never show an edge */}
      <g ref={farMountainsRef}>
        {[-400, 0, 400, 800].map((x) => (
          <path
            key={x}
            transform={`translate(${x} 0)`}
            d="M0 96V34C24 28 44 14 74 12S122 26 152 22 202 0 236 2 282 24 312 20 362 6 400 34V96Z"
            fill="#2F5C97"
          />
        ))}
      </g>
      <g ref={mountainsRef}>
        {[-400, 0, 400, 800].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M0 96V56C30 50 60 36 96 38S152 54 186 48 242 30 278 34 332 54 362 50 392 54 400 56V96Z" fill="#1E4C87" />
            <path d="M0 96V80C40 74 80 70 120 74S200 84 240 80 320 70 360 74 392 80 400 80V96Z" fill="#123A6E" />
          </g>
        ))}
      </g>

      {/* Lawn */}
      <rect x="-600" y="91" width="1600" height="5" fill="#1C4A3D" />

      {/* Campus along the road, tiled so it loops seamlessly */}
      <g ref={sceneryRef}>
        {[-SCENERY_W, 0, SCENERY_W].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <Campus />
          </g>
        ))}
      </g>

      {/* Road */}
      <rect x="-600" y="96" width="1600" height="36" fill="#001a3a" />
      <rect x="-600" y="96" width="1600" height="1.5" fill="#B5A36A" opacity="0.55" />
      <g ref={dashesRef}>
        {Array.from({ length: 34 }, (_, i) => (
          <rect key={i} x={(i - 13) * 48} y="114" width="26" height="3" rx="1.5" fill="#FFFFFF" opacity="0.7" />
        ))}
      </g>

      {/* Car */}
      <g transform="translate(138 0)">
        <g className={entrance && !reducedMotion ? 'car-entrance' : ''}>
          <g ref={surgeRef}>
            {/* Speed lines trail behind the car while driving */}
            <g className="speed-lines" stroke="#FFFFFF" strokeLinecap="round" strokeWidth="2">
              <line x1="-46" y1="58" x2="-14" y2="58" opacity="0.35" />
              <line x1="-62" y1="72" x2="-8" y2="72" opacity="0.5" />
              <line x1="-38" y1="86" x2="-12" y2="86" opacity="0.3" />
            </g>

            <ellipse cx="62" cy="109" rx="60" ry="3.5" fill="#000814" opacity="0.45" />

            <g ref={bodyRef}>
              {/* Drawn facing left; mirrored so the hood leads in the direction of travel */}
              <g transform="translate(124 0) scale(-1 1)">
              {/* Body with cut-out wheel arches */}
              <path
                d="M4 94V78q0-8 8-10l20-5 15-15q4-4 12-4h27q8 0 13 6l12 13q9 3 9 13v18h-11a15 15 0 0 0-30 0H41a15 15 0 0 0-30 0Z"
                fill="#F4F6F8"
              />
              {/* Windows */}
              <path d="M38 63 50 50q3-2 8-2h12v15Z" fill="#9DBDEB" />
              <path d="M74 48h11q7 0 11 5l9 10H74Z" fill="#9DBDEB" />
              {/* Gold beltline, door seam, lights */}
              <rect x="6" y="74" width="113" height="3.5" fill="#B5A36A" />
              <line x1="72" y1="63" x2="72" y2="92" stroke="#C9D2DC" strokeWidth="1.2" />
              <rect x="62" y="68" width="6" height="2" rx="1" fill="#8A97A8" />
              <rect x="113" y="69" width="7" height="4" rx="1.5" fill="#E0565B" />
              <rect x="4" y="69" width="4" height="5" rx="1" fill="#FFE7A3" />
              </g>
            </g>

            {/* Wheels */}
            {[30, 98].map((cx, i) => (
              <g key={cx} transform={`translate(${cx} 94)`}>
                <circle r="12.5" fill="#0D1B2E" />
                <g ref={wheelRefs[i]} style={wheelStyle}>
                  <circle r="7" fill="#C9D2DC" />
                  <path d="M0-6.5V6.5M-6.5 0H6.5" stroke="#6B7889" strokeWidth="1.6" />
                  <circle r="2" fill="#0D1B2E" />
                </g>
              </g>
            ))}
          </g>
        </g>
      </g>
    </svg>
  );
}

const TRUNK = '#3A2A22';
const GLASS = '#34506F';
// Memorial: cream brick, sandstone base, red tile roof.
const CREAM = '#CDB68A';
const CREAM_SHADE = '#B39C70';
const SANDSTONE = '#A39276';
const TRIM = '#EADFC4';
const TILE = '#B4492F';
const TILE_DARK = '#8E3824';
// Hunter: red brick with cream stone trim.
const RED_BRICK = '#9C4433';
const RED_BRICK_DARK = '#7A3327';
const STONE = '#E2D7B8';

/** One pass of scenery, in the order you drive past it: Styx, Memorial, Hunter. */
function Campus() {
  return (
    <g>
      <Pine x={20} h={30} />
      <Leafy x={60} r={13} />
      <Styx x={95} />
      <Leafy x={185} r={15} />
      <Pine x={215} h={28} />
      <Memorial x={250} />
      <Leafy x={515} r={14} />
      <Pine x={545} h={32} />
      <Leafy x={580} r={16} />
      <Hunter x={625} />
      <Leafy x={850} r={15} />
      <Pine x={895} h={28} />
      <Leafy x={945} r={12} />
      <Pine x={1000} h={36} />
      <Leafy x={1060} r={15} />
      <Pine x={1110} h={24} />
      <Leafy x={1170} r={13} />
      <Pine x={1230} h={30} />
      <Leafy x={1275} r={12} />
    </g>
  );
}

function Leafy({ x, r }: { x: number; r: number }) {
  return (
    <g transform={`translate(${x} 96)`}>
      <rect x="-1.5" y={-r - 4} width="3" height={r + 4} fill={TRUNK} />
      <circle cy={-r - 8} r={r} fill="#1F5B4A" />
      <circle cx={-r * 0.45} cy={-r - 4} r={r * 0.7} fill="#1A4F40" />
      <circle cx={r * 0.4} cy={-r * 1.4 - 8} r={r * 0.55} fill="#286B57" />
    </g>
  );
}

function Pine({ x, h }: { x: number; h: number }) {
  const w = h * 0.38;
  return (
    <g transform={`translate(${x} 96)`}>
      <rect x="-1.2" y="-5" width="2.4" height="5" fill={TRUNK} />
      <path d={`M0 ${-h}L${w} -5H${-w}Z`} fill="#174638" />
      <path d={`M0 ${-h}L${w * 0.7} ${-h * 0.45}H${-w * 0.7}Z`} fill="#1D5444" />
    </g>
  );
}

// Driftwood pieces of Styx, laid over the horse's silhouette: [x1, y1, x2, y2, shade]
const STYX_STICKS: [number, number, number, number, number][] = [
  // Tail
  [7, 69, 2, 85, 1], [8, 71, 4, 86, 2],
  // Legs
  [12, 77, 10, 96, 0], [17, 77, 18, 96, 2], [38, 77, 39, 96, 1], [43, 75, 45, 96, 0],
  // Barrel and hindquarters
  [6, 69, 26, 64, 2], [10, 75, 42, 66, 0], [14, 79, 40, 71, 1], [18, 66, 44, 76, 2], [8, 72, 30, 78, 1],
  // Neck, arched up
  [40, 70, 50, 47, 0], [44, 68, 54, 46, 2], [38, 64, 52, 52, 1],
  // Head, muzzle dipping forward
  [51, 45, 62, 54, 0], [54, 44, 60, 56, 2], [50, 49, 58, 51, 1],
];
const STYX_SHADES = ['#C4B8A2', '#958772', '#DDD3BD'];

/** Styx: Deborah Butterfield's driftwood horse, cast in bronze, at the edge of Ankeny Field. */
function Styx({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`} strokeLinecap="round">
      <path
        d="M6 70Q8 64 18 64L36 63Q43 61 46 54L50 46Q53 41 57 44L63 52Q64 56 60 55L55 52L51 60Q48 68 44 75L42 79L14 80Q8 78 6 70Z"
        fill="#7C705C"
      />
      {STYX_STICKS.map(([x1, y1, x2, y2, shade], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={STYX_SHADES[shade]} strokeWidth={i < 6 ? 2.6 : 2} />
      ))}
    </g>
  );
}

/** Memorial Building: cream brick, red tile roofs, and the clock tower over the arched entrance. */
function Memorial({ x }: { x: number }) {
  const floors = [66, 80];
  const windowXs = [8, 22, 48, 62, 78, 144, 160, 174, 200, 214];
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Hip roofs: end pavilions and the main block */}
      <path d="M38 60L50 45H180L192 60Z" fill={TILE} />
      <path d="M-2 56L7 43H35L42 56Z" fill={TILE} />
      <path d="M188 56L195 43H223L232 56Z" fill={TILE} />
      {/* Gabled dormers with three arched windows */}
      {[67, 163].map((cx) => (
        <g key={cx}>
          <rect x={cx - 9} y="48" width="18" height="12" fill={CREAM} />
          <path d={`M${cx - 11} 49L${cx} 39L${cx + 11} 49Z`} fill={CREAM_SHADE} />
          {[-6, -1.5, 3].map((dx) => (
            <path key={dx} d={`M${cx + dx} 58V53a1.5 1.5 0 0 1 3 0V58Z`} fill={GLASS} />
          ))}
        </g>
      ))}
      {/* Walls */}
      <rect x="40" y="60" width="150" height="36" fill={CREAM} />
      <rect x="0" y="56" width="40" height="40" fill={CREAM_SHADE} />
      <rect x="190" y="56" width="40" height="40" fill={CREAM_SHADE} />
      <rect x="-1" y="55" width="42" height="2" fill={TRIM} />
      <rect x="189" y="55" width="42" height="2" fill={TRIM} />
      <rect x="40" y="59" width="150" height="2" fill={TRIM} />
      {floors.map((y) =>
        windowXs.map((wx) => (
          <rect key={`${y}-${wx}`} x={wx} y={y} width="8" height="10" fill={GLASS} stroke={TRIM} strokeWidth="0.8" />
        ))
      )}
      <rect x="0" y="93" width="230" height="3" fill={SANDSTONE} />

      {/* Clock tower */}
      <rect x="100" y="20" width="30" height="52" fill={CREAM} />
      <rect x="125" y="20" width="5" height="52" fill={CREAM_SHADE} />
      {[46, 56].map((y) => (
        <g key={y}>
          <rect x="107" y={y} width="7" height="8" fill={GLASS} />
          <rect x="116" y={y} width="7" height="8" fill={GLASS} />
        </g>
      ))}
      <rect x="97" y="40" width="36" height="3" fill={TRIM} />
      <path d="M106 37V30a3.5 3.5 0 0 1 7 0V37ZM117 37V30a3.5 3.5 0 0 1 7 0V37Z" fill="#2A2A33" />
      <path d="M103 37V29a12 12 0 0 1 24 0" fill="none" stroke={SANDSTONE} strokeWidth="1.5" />
      <rect x="100" y="2" width="30" height="20" fill="#E6D9B8" />
      <circle cx="115" cy="12" r="6.5" fill="#FAF7EE" stroke="#4A4038" strokeWidth="1" />
      <path d="M115 12V7.5M115 12L118.5 13.5" stroke="#2A2A33" strokeWidth="1" strokeLinecap="round" />
      <rect x="97" y="-1" width="36" height="4" fill={TRIM} />
      {Array.from({ length: 9 }, (_, i) => (
        <rect key={i} x={98.5 + i * 3.9} y="3" width="1.8" height="1.6" fill="#C9B88F" />
      ))}
      <path d="M96 -1L115 -21L134 -1Z" fill={TILE} />
      <path d="M115 -21L134 -1H115Z" fill={TILE_DARK} />
      <path d="M115 -21V-28M112.5 -26H117.5" stroke="#3A3A44" strokeWidth="0.9" />
      {/* Sandstone base with the arched entrance and steps */}
      <rect x="98" y="70" width="34" height="26" fill={SANDSTONE} />
      <path d="M105 96V84a10 10 0 0 1 20 0V96" fill="none" stroke="#C4B494" strokeWidth="2" />
      <path d="M107 96V84a8 8 0 0 1 16 0V96Z" fill="#3A2B22" />
      <rect x="104" y="93" width="22" height="3" fill="#C4B494" />
    </g>
  );
}

/** Hunter Conservatory: three-story red brick with cream cornices, and the fountain out front. */
function Hunter({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x="0" y="42" width="180" height="54" fill={RED_BRICK} />
      <rect x="-2" y="40" width="184" height="3" fill={STONE} />
      {/* Top floor */}
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={6 + i * 14.5} y="46" width="8" height="7" fill={GLASS} stroke={STONE} strokeWidth="0.8" />
      ))}
      {/* Entablature between the second and top floors */}
      <rect x="-3" y="56" width="186" height="5" fill={STONE} />
      <rect x="-1" y="61" width="182" height="1.2" fill="#C9BC98" />
      {/* Second floor: paired windows */}
      {Array.from({ length: 6 }, (_, i) => (
        <g key={i}>
          <rect x={6 + i * 29.5} y="64" width="19" height="9" fill={STONE} />
          <rect x={7.5 + i * 29.5} y="65" width="7.5" height="7" fill={GLASS} />
          <rect x={16 + i * 29.5} y="65" width="7.5" height="7" fill={GLASS} />
        </g>
      ))}
      {/* Ground floor: windows under brick arches with cream keystones */}
      {[8, 30, 52, 118, 140, 162].map((wx) => (
        <g key={wx}>
          <path d={`M${wx - 3} 81a8 5 0 0 1 16 0`} fill="none" stroke={RED_BRICK_DARK} strokeWidth="1.6" />
          <rect x={wx + 3.5} y="75" width="3" height="3" fill={STONE} />
          <rect x={wx - 1} y="80" width="12" height="1.5" fill={STONE} />
          <rect x={wx} y="81.5" width="10" height="9.5" fill={GLASS} stroke={STONE} strokeWidth="0.8" />
        </g>
      ))}
      {/* Entrance with arched stone surround, lamps either side */}
      <path d="M80 93V80a10 10 0 0 1 20 0V93Z" fill={STONE} />
      <rect x="84" y="80" width="12" height="13" fill="#6B4428" />
      <path d="M90 80V93" stroke="#4E301C" strokeWidth="0.8" />
      {[75, 105].map((lx) => (
        <g key={lx}>
          <rect x={lx - 0.6} y="84" width="1.2" height="9" fill="#2A2A33" />
          <circle cx={lx} cy="83.5" r="1.8" fill="#FFF6DA" />
        </g>
      ))}
      <rect x="0" y="92" width="180" height="4" fill={STONE} />

      {/* Fountain: wide stone bowl on a pedestal, out on the lawn */}
      <g transform="translate(58 2)">
        <path d="M0 80V71Q-1 66 0 61Q1 66 0 71" fill="none" stroke="#DCEFFB" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M-1.5 71Q-6 64 -9 74M1.5 71Q6 64 9 74" fill="none" stroke="#DCEFFB" strokeWidth="1" strokeLinecap="round" opacity="0.85" />
        <path d="M-19 77H19L14 85H-14Z" fill="#E4D9BC" stroke="#B9AC88" strokeWidth="0.6" />
        <rect x="-19.5" y="75.8" width="39" height="2.4" rx="1.2" fill="#F3ECD8" />
        <path d="M-4.5 85H4.5L6 94H-6Z" fill="#D2C5A2" />
        <ellipse cy="94" rx="16" ry="2" fill="#CDBF9B" />
      </g>
    </g>
  );
}
