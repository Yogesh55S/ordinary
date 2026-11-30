'use client';

import { useEffect, useRef } from 'react';

// Lines shown one per swing, after the current headline (passed as `children`). Edit freely.
const TEXTS = [
  { a: 'You have the idea.', b: 'I have the knowledge.' },
  { a: 'You dream the product.', b: 'I write the code.' },
  { a: 'Websites that sell.', b: 'Apps that just work.' },
  { a: 'You set the deadline.', b: 'I ship before it.' },
];

const HALF = 2.1; // seconds per half swing (left → right)
const MAX_AMP = 0.6; // rad, swing amplitude on wide screens
const F = 24; // px, softness of the wipe edge
const BOB_GAP = 18; // px between the bottom of the headline and the top of the bob
const SHADOW = { x: 12, y: 18 }; // px, screen-space offset of the pendulum's shadow
const REDUCED_STEP = 4000; // ms between texts when motion is reduced

const wrap = (i, n) => ((i % n) + n) % n;
const setMask = (el, value) => {
  el.style.maskImage = value;
  el.style.webkitMaskImage = value;
};

/** Line + bob as one SVG. Rendered twice: the pendulum, and its blurred shadow. */
function Rig({ refs, shadow = false }) {
  const fade = shadow ? 'ol-ph-fade-s' : 'ol-ph-fade';
  return (
    <svg ref={refs.svg} width="0" height="0">
      <defs>
        {/* userSpaceOnUse: a vertical line has a zero-width bbox, so a bbox gradient would not paint.
            y1/y2 are set on resize so the fade starts at the top edge of the hero. */}
        <linearGradient ref={refs.grad} id={fade} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="40">
          <stop offset="0" style={{ stopColor: 'var(--ol-ink)', stopOpacity: 0 }} />
          <stop offset="1" style={{ stopColor: 'var(--ol-ink)', stopOpacity: 0.85 }} />
        </linearGradient>
      </defs>
      <line ref={refs.line} x1="0" y1="0" x2="0" y2="0" stroke={`url(#${fade})`} strokeWidth="1.75" strokeLinecap="round" />
      <circle ref={refs.bob} cx="0" cy="0" r="0" className="ol-ph__bob" />
    </svg>
  );
}

/**
 * Hero headline that a pendulum wipes from one text to the next as it swings.
 * The rope runs across the whole headline and the bob hangs just below it, so the
 * text changes exactly where the rope crosses it. The first layer is the existing
 * headline (children). The loop only writes transform + mask-image.
 */
export default function PendulumHeadline({ children }) {
  const boxRef = useRef(null);
  const pendRef = useRef(null);
  const shadowRef = useRef(null);
  const layerRefs = useRef([]);
  const rig = { svg: useRef(null), grad: useRef(null), line: useRef(null), bob: useRef(null) };
  const shadowRig = { svg: useRef(null), grad: useRef(null), line: useRef(null), bob: useRef(null) };

  useEffect(() => {
    const box = boxRef.current;
    const hero = box.closest('section') ?? box.parentElement;
    const pend = pendRef.current;
    const shade = shadowRef.current;
    const rigs = [rig, shadowRig].map((r) => ({ svg: r.svg.current, grad: r.grad.current, line: r.line.current, bob: r.bob.current }));
    const layers = layerRefs.current;
    const n = layers.length;
    // yMid: vertical distance pivot → headline middle; reach: rope's half-sweep at that height.
    // w/h: headline box size; pad: how far the wipe must overshoot so the tilted edge clears its corners.
    const g = { cx: 0, yMid: 1, A: 0, reach: 1, boxLeft: 0, boxRight: 0, w: 1, h: 1, pad: F };
    let alive = true;

    const layout = () => {
      const h = hero.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const p = pend.offsetParent?.getBoundingClientRect() ?? h;
      const W = h.width;
      const R = W < 700 ? 14 : 20; // bob radius
      const mid = b.top + b.height / 2 - h.top; // headline middle, from hero top
      const half = b.height / 2;
      const boxHalf = b.width / 2;

      // To sweep the full headline the rope must clear boxHalf + pad at the headline's middle.
      // If the hero is too short for that, the pivot moves above the hero (clipped, the line
      // just enters from the top edge). Capped so it never gets absurdly long.
      const needed = (boxHalf + F + half * Math.tan(MAX_AMP)) / Math.tan(MAX_AMP);
      const yMid = Math.min(Math.max(mid, needed), mid + h.height * 0.6);
      const raise = yMid - mid; // px the pivot sits above the hero's top edge
      const L = yMid + half + BOB_GAP + R; // pivot → bob centre
      const limit = W / 2 - R - 16; // keep the bob on screen
      const A = Math.min(MAX_AMP, Math.asin(Math.min(1, Math.max(0, limit / L))));
      Object.assign(g, {
        cx: W / 2,
        yMid,
        A,
        reach: Math.max(1, yMid * Math.tan(A)),
        boxLeft: b.left - h.left,
        boxRight: b.right - h.left,
        w: b.width,
        h: b.height,
        pad: F + half * Math.tan(A),
      });

      const left = `${h.left + W / 2 - p.left}px`;
      const top = `${h.top - raise - p.top}px`;
      for (const el of [pend, shade]) {
        el.style.left = left;
        el.style.top = top;
      }

      // SVG spans x ∈ [-R, R] around the pivot; the line sits at x = R.
      const sw = 2 * R;
      const sh = L + R + 2;
      for (const r of rigs) {
        r.svg.setAttribute('width', sw);
        r.svg.setAttribute('height', sh);
        r.svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
        r.svg.style.left = `${-R}px`;
        r.grad.setAttribute('y1', raise);
        r.grad.setAttribute('y2', raise + 48);
        r.line.setAttribute('x1', R);
        r.line.setAttribute('x2', R);
        r.line.setAttribute('y2', L);
        r.bob.setAttribute('cx', R);
        r.bob.setAttribute('cy', L);
        r.bob.setAttribute('r', R);
      }
    };

    const ro = new ResizeObserver(layout);
    ro.observe(hero);
    ro.observe(box);
    layout();
    // Fonts change the headline's height (and so the rope length) once they load.
    document.fonts?.ready.then(() => alive && layout());

    const rotate = (angle) => {
      // CSS rotate() is clockwise, which swings the bob left; negate so +angle means right.
      pend.style.transform = `rotate(${-angle}rad)`;
      // The shadow offset is in screen space, so it is applied before the rotation.
      shade.style.transform = `translate(${SHADOW.x}px, ${SHADOW.y}px) rotate(${-angle}rad)`;
    };

    let raf = 0;
    let timer = 0;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // shortcut: reads the preference once on mount; a live toggle needs a reload.
      rotate(0);
      let i = 0;
      layers.forEach((el, j) => {
        el.style.visibility = 'visible';
        el.style.opacity = j === 0 ? '1' : '0';
        // !important so it survives the global reduced-motion transition reset.
        el.style.setProperty('transition', 'opacity 300ms ease', 'important');
      });
      timer = setInterval(() => {
        layers[i].style.opacity = '0';
        i = wrap(i + 1, n);
        layers[i].style.opacity = '1';
      }, REDUCED_STEP);
    } else {
      const html = document.documentElement;
      let phase = 0;
      let last = performance.now();
      let k = -1;

      const tick = (now) => {
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        // Hold at the left end while the site intro loader covers the page.
        if (html.getAttribute('data-ol-intro') !== 'wait') phase += (dt * Math.PI) / HALF;

        const angle = -g.A * Math.cos(phase);
        rotate(angle);

        const kNow = Math.floor(phase / Math.PI);
        const ci = wrap(kNow, n);
        const ni = wrap(kNow + 1, n);
        if (kNow !== k) {
          k = kNow;
          layers.forEach((el, i) => {
            el.style.visibility = i === ci || i === ni ? 'visible' : 'hidden';
          });
        }

        // Where the rope crosses the headline's middle. When the sweep already covers the
        // headline, lo/hi equal the sweep and the edge is exactly under the rope; on narrow
        // screens the range is stretched so the wipe still starts and ends off the text.
        const ropeX = g.cx + g.yMid * Math.tan(angle);
        const lo = Math.min(g.cx - g.reach, g.boxLeft - g.pad);
        const hi = Math.max(g.cx + g.reach, g.boxRight + g.pad);
        const edge = lo + ((ropeX - (g.cx - g.reach)) / (2 * g.reach)) * (hi - lo) - g.boxLeft;
        // Tilt the edge to run parallel to the rope: the gradient points along the rope's normal,
        // and `pos` is where the edge (through edge, mid-height) falls on that gradient line.
        const cos = Math.cos(angle);
        const len = g.w * Math.abs(cos) + g.h * Math.abs(Math.sin(angle));
        const pos = (edge - g.w / 2) * cos + len / 2;
        const deg = 90 - (angle * 180) / Math.PI;
        const SHOW = `linear-gradient(${deg}deg, #000 ${pos - F}px, transparent ${pos + F}px)`;
        const HIDE = `linear-gradient(${deg}deg, transparent ${pos - F}px, #000 ${pos + F}px)`;
        const ltr = k % 2 === 0;
        setMask(layers[ni], ltr ? SHOW : HIDE);
        setMask(layers[ci], ltr ? HIDE : SHOW);

        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(timer);
      ro.disconnect();
    };
    // Refs are stable; the rig objects are rebuilt each render but point at the same nodes.
  }, []);

  const setLayer = (i) => (el) => {
    layerRefs.current[i] = el;
  };

  return (
    <>
      <div ref={boxRef} className="ol-ph" aria-hidden="true">
        <div ref={setLayer(0)} className="ol-ph__layer">
          {children}
        </div>
        {TEXTS.map((t, i) => (
          <div key={t.b} ref={setLayer(i + 1)} className="ol-ph__layer">
            <p className="ol-ph__text">
              {t.a}
              <span>{t.b}</span>
            </p>
          </div>
        ))}
      </div>

      <div ref={shadowRef} className="ol-ph__pend ol-ph__pend--shadow" aria-hidden="true">
        <Rig refs={shadowRig} shadow />
      </div>
      <div ref={pendRef} className="ol-ph__pend" aria-hidden="true">
        <Rig refs={rig} />
      </div>
    </>
  );
}
