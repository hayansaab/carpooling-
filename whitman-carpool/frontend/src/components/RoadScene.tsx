import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface RoadSceneProps {
  /** True while real work (sign-in, session check) is in progress: the car speeds up. */
  driving: boolean;
  /** Roll the car in from the left once when the scene first mounts. */
  entrance?: boolean;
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
const SCENERY_W = 1200;

const speedAt = (p: number) => CRUISE + (1 - CRUISE) * p * p;

/**
 * A small car cruising past Whitman (Stick, Memorial, Hunter, and trees) with
 * the Blue Mountains drifting by behind. The car is always moving; while
 * `driving`, the wheels, lane markings, and scenery speed up together and the
 * car surges forward, then it eases back to cruising speed.
 *
 * Every animation runs through the Web Animations API on transform only, so
 * it never blocks clicks or navigation and can reverse mid-way.
 */
export default function RoadScene({ driving, entrance = false, className = '' }: RoadSceneProps) {
  const reducedMotion = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const dashesRef = useRef<SVGGElement>(null);
  const sceneryRef = useRef<SVGGElement>(null);
  const mountainsRef = useRef<SVGGElement>(null);
  const surgeRef = useRef<SVGGElement>(null);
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
          { duration: 9000, iterations: Infinity }
        )
      );
    }
    if (mountainsRef.current) {
      made.push(
        mountainsRef.current.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-400px)' }], {
          duration: 18000,
          iterations: Infinity,
        })
      );
    }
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

  const wheelStyle = { transformBox: 'fill-box', transformOrigin: 'center' } as const;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 400 132"
      preserveAspectRatio="xMidYMax meet"
      overflow="visible"
      className={`block h-[116px] w-full sm:h-[140px] lg:h-[180px] ${driving && !reducedMotion ? 'is-driving' : ''} ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      {/* Blue Mountains on the horizon, tiled so wide screens never show an edge */}
      <g ref={mountainsRef}>
        {[-400, 0, 400, 800].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M0 96V72C30 66 50 58 80 60S130 70 160 64 210 50 240 52 290 66 320 64 370 70 400 72V96Z" fill="#0B3A73" />
            <path d="M0 96V86C40 82 70 78 110 80S180 88 220 84 300 76 340 80 380 86 400 86V96Z" fill="#06305F" />
          </g>
        ))}
      </g>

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

const BRICK = '#7E4238';
const BRICK_DARK = '#5E2F29';
const ROOF = '#2E2430';
const LIT = '#FFE7A3';
const TRUNK = '#3A2A22';

/** One pass of scenery, in the order you drive past it: Stick, Memorial, Hunter. */
function Campus() {
  return (
    <g>
      <Pine x={20} h={30} />
      <Leafy x={60} r={13} />
      <StickHouse x={110} />
      <Leafy x={230} r={15} />
      <Pine x={262} h={26} />
      <Memorial x={320} />
      <Leafy x={560} r={12} />
      <Leafy x={590} r={16} />
      <Pine x={630} h={34} />
      <Hunter x={700} />
      <Leafy x={880} r={14} />
      <Pine x={930} h={28} />
      <Leafy x={985} r={12} />
      <Pine x={1040} h={36} />
      <Leafy x={1100} r={15} />
      <Pine x={1160} h={24} />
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

/** Stick: a two-story house with a front gable and a porch. */
function StickHouse({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x="0" y="62" width="84" height="34" fill="#D9CBA6" />
      <path d="M-5 64L42 38L89 64Z" fill={ROOF} />
      <path d="M30 52L42 44L54 52V62H30Z" fill="#CBBB93" />
      <rect x="38" y="51" width="8" height="7" fill={LIT} opacity="0.85" />
      {[10, 64].map((wx) => (
        <rect key={wx} x={wx} y="67" width="10" height="9" fill={LIT} opacity="0.8" />
      ))}
      {/* Porch */}
      <path d="M4 82H80L84 79H0Z" fill={ROOF} />
      {[8, 30, 54, 76].map((px) => (
        <rect key={px} x={px} y="82" width="2" height="14" fill="#F2EAD6" />
      ))}
      <rect x="38" y="84" width="8" height="12" fill="#5B4636" />
      <rect x="-1" y="94" width="86" height="2" fill="#F2EAD6" />
    </g>
  );
}

/** Memorial Building: long brick wings around the clock tower, facing the road. */
function Memorial({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Wings */}
      <path d="M0 68L6 60H78V96H0Z" fill={ROOF} />
      <path d="M122 60H194L200 68V96H122Z" fill={ROOF} />
      <rect x="0" y="68" width="80" height="28" fill={BRICK} />
      <rect x="120" y="68" width="80" height="28" fill={BRICK} />
      {[8, 24, 40, 56, 128, 144, 160, 176].map((wx) => (
        <g key={wx}>
          <path d={`M${wx} 76a4 4 0 0 1 8 0v6h-8Z`} fill={LIT} opacity="0.75" />
          <rect x={wx} y="86" width="8" height="6" fill={LIT} opacity="0.55" />
        </g>
      ))}
      {/* Clock tower */}
      <rect x="80" y="26" width="40" height="70" fill={BRICK_DARK} />
      <rect x="84" y="26" width="32" height="70" fill={BRICK} />
      <path d="M77 28L100 4L123 28Z" fill={ROOF} />
      <rect x="78" y="27" width="44" height="3" fill="#C9B48A" />
      <circle cx="100" cy="42" r="8" fill="#F2EAD6" />
      <circle cx="100" cy="42" r="8" fill="none" stroke="#C9B48A" strokeWidth="1.2" />
      <path d="M100 42V36.5M100 42L104 44" stroke={ROOF} strokeWidth="1.3" strokeLinecap="round" />
      <path d="M94 66a6 6 0 0 1 12 0v6H94Z" fill={LIT} opacity="0.8" />
      {/* Arched entrance */}
      <path d="M92 96V84a8 8 0 0 1 16 0V96Z" fill="#3A1F1B" />
    </g>
  );
}

/** Hunter Conservatory: gabled brick hall with a tall, pointed tower. */
function Hunter({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Hall */}
      <rect x="0" y="60" width="104" height="36" fill={BRICK} />
      <path d="M-4 62L52 36L108 62Z" fill={ROOF} />
      <path d="M40 74a12 12 0 0 1 24 0v16H40Z" fill={LIT} opacity="0.8" />
      <path d="M52 62V90M40 80H64" stroke={BRICK} strokeWidth="1.2" />
      {[10, 24, 76, 90].map((wx) => (
        <path key={wx} d={`M${wx} 72a3.5 3.5 0 0 1 7 0v10h-7Z`} fill={LIT} opacity="0.65" />
      ))}
      {/* Tower */}
      <rect x="104" y="30" width="26" height="66" fill={BRICK_DARK} />
      <rect x="107" y="30" width="20" height="66" fill={BRICK} />
      <path d="M101 32L117 2L133 32Z" fill={ROOF} />
      <path d="M113 42a4 4 0 0 1 8 0v8h-8Z" fill={LIT} opacity="0.75" />
      <rect x="113" y="62" width="8" height="10" fill={LIT} opacity="0.6" />
      <path d="M111 96V84a6 6 0 0 1 12 0V96Z" fill="#3A1F1B" />
    </g>
  );
}
