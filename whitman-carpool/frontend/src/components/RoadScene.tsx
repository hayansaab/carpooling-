import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface RoadSceneProps {
  /** True only while real work (sign-in, session check) is in progress. */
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

/**
 * A small car on a road below the Blue Mountains. While `driving`, the wheels
 * spin, the lane markings scroll, and the car accelerates: all three share one
 * speed value that eases in, so the motion reads as a car picking up speed
 * rather than a looping spinner. When `driving` turns off, it brakes to a stop.
 *
 * Every animation runs through the Web Animations API on transform only, so
 * it never blocks clicks or navigation and can reverse mid-way.
 */
export default function RoadScene({ driving, entrance = false, className = '' }: RoadSceneProps) {
  const reducedMotion = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const dashesRef = useRef<SVGGElement>(null);
  const surgeRef = useRef<SVGGElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const wheelRefs = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];

  const loops = useRef<Animation[]>([]);
  const progress = useRef(0); // 0 = parked, 1 = full speed
  const frame = useRef<number>();

  // Build the looping animations once, parked (playbackRate 0).
  useEffect(() => {
    if (reducedMotion) return;
    const made: Animation[] = [];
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
    made.forEach((a) => (a.playbackRate = 0));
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
      const speed = p * p;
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
      {[-400, 0, 400].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M0 96V72C30 66 50 58 80 60S130 70 160 64 210 50 240 52 290 66 320 64 370 70 400 72V96Z" fill="#0B3A73" />
          <path d="M0 96V86C40 82 70 78 110 80S180 88 220 84 300 76 340 80 380 86 400 86V96Z" fill="#06305F" />
        </g>
      ))}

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
