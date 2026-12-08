import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { gsap, ScrollTrigger, SplitText, useGSAP, prefersReducedMotion } from '@/lib/gsap';
import { useTheme } from '@/lib/theme';
import { BMW_MODELS } from '../data/models';
import { WarpCarousel, type WarpCard } from '@/components/ui/warp-carousel';
import '../styles/gallery.css';

const N = BMW_MODELS.length;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Seconds the ring rests between autoplay spins. The spin itself runs ~3.7s. */
const AUTOPLAY_INTERVAL = 6.5;
/** How long a spin takes to carry the new card to the front, near enough. */
const SPIN_SETTLE_MS = 1200;

/**
 * Paint for each car on the warp ring.
 *  pos,
 *  zoom    : how the hero photograph is cropped into the portrait card. These are
 *            landscape frames, so each one is zoomed and anchored to put that car's
 *            nose -- headlight, grille, badge -- in the middle of the card.
 *  mesh    : 6x7 mesh gradient read top-left to bottom-right. Fewer than 42 colours
 *            are spread evenly, so this list reads as a top-to-bottom ramp in the
 *            car's own paint colour. It backs the card until the photo decodes.
 *  numeral : horizontal fill of the big power figure.
 *  accent  : the small graphic under the numeral.
 *  glow    : the light this card throws onto the top and bottom edges of the stage,
 *            and the wash laid over its photograph.
 */
const PAINT: Record<
  string,
  { pos: string; zoom: number; mesh: string[]; numeral: [string, string]; accent: string; glow: string; detail: WarpCard['detail']; labels?: string[] }
> = {
  // Toronto Red — the M2 in the gallery photo
  m2: {
    pos: '50% 62%',
    zoom: 1.45,
    mesh: ['#1a0004', '#2e0207', '#4a030b', '#6d0410', '#9c0616', '#c8081c', '#e2001a', '#f0431f', '#ff7a3d', '#ffb37a'],
    numeral: ['#fff4ef', '#ff7a4d'],
    accent: '#ff6a3d',
    glow: '#e2001a',
    detail: 'ring',
  },
  // Portimao Blue — the M3
  m3: {
    pos: '50% 62%',
    zoom: 1.4,
    mesh: ['#00060f', '#00142c', '#002150', '#003478', '#0049a8', '#0063d2', '#0f85f0', '#44a9ff', '#86cdff', '#cfeaff'],
    numeral: ['#f2fbff', '#3ad2ff'],
    accent: '#5ec8ff',
    glow: '#0066b1',
    detail: 'wave',
  },
  // Frozen Black — the M4, lit by an M-red edge
  m4: {
    pos: '50% 60%',
    zoom: 1.4,
    mesh: ['#000000', '#07080a', '#101317', '#1b2026', '#2a3139', '#3c454f', '#525d69', '#6d7883', '#9aa3ad', '#d2d7dc'],
    numeral: ['#ffffff', '#ff4b57'],
    accent: '#e2001a',
    glow: '#8c1220',
    detail: 'cross',
    labels: ['G82 COUPÉ', 'M', '4'],
  },
  // Alpine White over Brooklyn Grey — the M5
  m5: {
    pos: '50% 80%',
    zoom: 1.2,
    mesh: ['#060708', '#13171c', '#242b33', '#3a434e', '#56606d', '#78828e', '#9ca5af', '#c2c9d1', '#e2e7ec', '#ffffff'],
    numeral: ['#ffffff', '#9fb4cc'],
    accent: '#dfe6ee',
    glow: '#7f93ab',
    detail: 'ring',
  },
  // Marina Bay Blue — the M8
  m8: {
    pos: '62% 75%',
    zoom: 1.35,
    mesh: ['#04000f', '#0b0326', '#160a45', '#23146d', '#32219c', '#4335c8', '#5f55e8', '#8080ff', '#aab0ff', '#dde4ff'],
    numeral: ['#fdf8ff', '#9d8bff'],
    accent: '#a99bff',
    glow: '#3b2fc0',
    detail: 'wave',
  },
};

/** One card per car, in lineup order. Module-level so the carousel never re-uploads its textures. */
const WARP_CARDS: WarpCard[] = BMW_MODELS.map((m) => {
  const p = PAINT[m.id];
  return {
    title: `${m.name}\n${m.chassisCode}`,
    value: m.specs.power.replace(/\D+/g, ''),
    unit: 'HP',
    footer: m.descriptor,
    image: m.heroImage,
    imagePosition: p.pos,
    imageZoom: p.zoom,
    mesh: p.mesh,
    numeral: p.numeral,
    accent: p.accent,
    glow: p.glow,
    detail: p.detail,
    labels: p.labels,
  };
});

/**
 * "01 — THE LINEUP"
 * The cars ride a warp carousel (WebGL ring, src/components/ui/warp-carousel.tsx):
 * it autoplays, and also answers drag, a click on the left/right third, and the arrow keys.
 * The index is controlled here so the counter, the progress bar, the centre name and the
 * explore link all follow the card at the front. The section no longer pins — the ring spins
 * on its own clock — so scrollToSection('lineup') resolves through the DOM id instead of a
 * ScrollTrigger id, which resolveSectionY() already falls back to.
 */
export const HorizontalModelGallery: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  // The ring takes a moment to carry the new card to the front. The counter, the name and the
  // bar lead it, as feedback that the click registered, but the explore link has to name the car
  // actually facing the viewer -- otherwise it sends you to the one still on its way in.
  const [frontIndex, setFrontIndex] = useState(0);
  const { theme } = useTheme();
  const active = BMW_MODELS[frontIndex] ?? BMW_MODELS[0];

  /** Set by the setup effect; moves the centre name/descriptor from one model to the next. */
  const swapName = useRef<(to: number) => void>(() => {});

  useGSAP(
    () => {
      const section = sectionRef.current;
      if (!section) return;
      const q = gsap.utils.selector(section);

      // ---- centre name: all five stacked in one cell, characters clip-masked ----
      const nowItems = q('.lineup__now-item') as HTMLElement[];
      const nowSplits: SplitText[] = [];
      let nowIndex = 0;
      nowItems.forEach((item, i) => {
        const nameEl = item.querySelector('.lineup__now-name') as HTMLElement;
        const descEl = item.querySelector('.lineup__now-desc') as HTMLElement;
        nowSplits.push(
          SplitText.create(nameEl, {
            type: 'chars',
            mask: 'chars',
            aria: 'auto',
            autoSplit: true,
            onSplit(self) {
              gsap.set(self.chars, { yPercent: i === nowIndex ? 0 : 110 });
              gsap.set(descEl, { autoAlpha: i === nowIndex ? 1 : 0 });
            },
          })
        );
      });

      swapName.current = (to: number) => {
        const from = nowIndex;
        if (from === to || !nowSplits[from] || !nowSplits[to]) return;
        nowIndex = to;
        const dir = to > from ? 1 : -1;
        const outChars = nowSplits[from].chars;
        const inChars = nowSplits[to].chars;
        const outDesc = nowItems[from].querySelector('.lineup__now-desc');
        const inDesc = nowItems[to].querySelector('.lineup__now-desc');
        gsap.killTweensOf([outChars, inChars, outDesc, inDesc]);
        gsap.to(outChars, { yPercent: -110 * dir, duration: 0.4, stagger: 0.018, ease: 'power3.in' });
        gsap.to(outDesc, { autoAlpha: 0, duration: 0.25 });
        gsap.fromTo(inChars, { yPercent: 110 * dir }, { yPercent: 0, duration: 0.8, stagger: 0.03, ease: 'expo.out', delay: 0.18 });
        gsap.to(inDesc, { autoAlpha: 1, duration: 0.5, delay: 0.3 });
      };

      // ---- title intro: eyebrow + SplitText headline + the stage, once, on approach ----
      const h2 = q('.lineup__h2')[0] as HTMLElement;
      let introPlay: (() => void) | null = null;
      let entered = false;
      ScrollTrigger.create({
        trigger: section,
        start: 'top 78%',
        once: true,
        onEnter: () => {
          entered = true;
          introPlay?.();
        },
      });
      const headSplit = SplitText.create(h2, {
        type: 'lines',
        mask: 'lines',
        aria: 'auto',
        autoSplit: true,
        onSplit(self) {
          const tl = gsap.timeline({ paused: !entered, defaults: { ease: 'expo.out' } });
          tl.from(self.lines, { yPercent: 110, duration: 1.1, stagger: 0.1 }, 0)
            .from(q('.lineup__eyebrow'), { autoAlpha: 0, y: 14, duration: 0.8, ease: 'power3.out' }, 0)
            .from(q('.lineup__controls, .lineup__now'), { autoAlpha: 0, y: 14, duration: 0.8, stagger: 0.08, ease: 'power3.out' }, 0.25)
            .from(q('.lineup__stage'), { autoAlpha: 0, y: 28, duration: 1.1, ease: 'power3.out' }, 0.15);
          introPlay = () => tl.play();
          return tl;
        },
      });

      return () => {
        swapName.current = () => {};
        nowSplits.forEach((s) => s.revert());
        headSplit.revert();
      };
    },
    { scope: sectionRef }
  );

  // Counter, bar and centre name follow the card at the front. The first paint is static.
  const first = useRef(true);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const counterCur = section.querySelector('.lineup__count-cur') as HTMLElement | null;
    const barFill = section.querySelector('.lineup__bar-fill') as HTMLElement | null;
    if (counterCur) counterCur.textContent = pad2(index + 1);
    if (barFill) gsap.set(barFill, { scaleX: (index + 1) / N });
    if (first.current) {
      first.current = false;
      return;
    }
    swapName.current(index);
    if (counterCur) {
      gsap.fromTo(counterCur, { yPercent: 70, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.45, ease: 'power3.out', overwrite: true });
    }
  }, [index]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setFrontIndex(index);
      return;
    }
    const t = window.setTimeout(() => setFrontIndex(index), SPIN_SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [index]);

  const step = (d: 1 | -1) => setIndex((i) => (i + d + N) % N);

  return (
    <section ref={sectionRef} id="lineup" className="lineup" data-mode="warp" aria-labelledby="lineup-title">
      <header className="lineup__head">
        <div className="lineup__title">
          <p className="lineup__eyebrow">
            <span className="m-badge-stripes" aria-hidden="true">
              <span className="m-stripe-1" />
              <span className="m-stripe-2" />
              <span className="m-stripe-3" />
            </span>
            <span>01 — The Lineup</span>
          </p>
          <h2 id="lineup-title" className="lineup__h2">
            Choose your weapon
          </h2>
        </div>

        {/* the model currently at the front of the ring */}
        <div className="lineup__now" aria-hidden="true">
          {BMW_MODELS.map((m) => (
            <div className="lineup__now-item" key={m.id}>
              <span className="lineup__now-name">{m.name}</span>
              <span className="lineup__now-desc">{m.descriptor}</span>
            </div>
          ))}
        </div>

        <div className="lineup__controls">
          <p className="lineup__count" aria-label="Model position">
            <span className="lineup__count-cur-wrap">
              <span className="lineup__count-cur">01</span>
            </span>
            <span className="lineup__count-sep" aria-hidden="true">/</span>
            <span className="lineup__count-total">{pad2(N)}</span>
          </p>
          <div className="lineup__btns">
            <button type="button" className="lineup__btn" data-lineup-prev aria-label="Previous model" onClick={() => step(-1)}>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" className="lineup__btn" data-lineup-next aria-label="Next model" onClick={() => step(1)}>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="lineup__bar" aria-hidden="true">
          <span className="lineup__bar-fill" />
        </div>
      </header>

      <div className="lineup__stage">
        <WarpCarousel
          className="lineup__warp"
          cards={WARP_CARDS}
          index={index}
          onIndexChange={setIndex}
          autoplay
          interval={AUTOPLAY_INTERVAL}
          step={1}
          warp={1}
          background={theme === 'light' ? '#f5f4f2' : '#050505'}
          ariaLabel="BMW M lineup"
          style={{ width: '100%', height: '100%', minHeight: 0, aspectRatio: 'auto' }}
        />

        {/* the ring is a canvas and cannot hold a link, so navigation lives here */}
        <Link className="lineup__explore" to={`/models/${active.id}`}>
          <span className="lineup__explore-label">Explore {active.name}</span>
          <span className="lineup__explore-arrow" aria-hidden="true">
            <ArrowRight size={16} strokeWidth={2.5} />
          </span>
        </Link>
      </div>
    </section>
  );
};
