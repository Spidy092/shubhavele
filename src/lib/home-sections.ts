const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

let moodSwapTimer = 0;
let moodDoneTimer = 0;
let moodTiltTimer = 0;

export function transitionMoodPreview(
  preview: HTMLAnchorElement,
  art: HTMLImageElement | null,
  nextSrc: string,
  nextAlt: string,
): void {
  if (moodSwapTimer) {
    window.clearTimeout(moodSwapTimer);
    moodSwapTimer = 0;
  }
  if (moodDoneTimer) {
    window.clearTimeout(moodDoneTimer);
    moodDoneTimer = 0;
  }
  if (moodTiltTimer) {
    window.clearTimeout(moodTiltTimer);
    moodTiltTimer = 0;
  }

  if (reducedMotionQuery.matches) {
    preview.classList.remove('is-tilting-in');
    if (art) {
      art.classList.remove('is-crossfading');
      art.src = nextSrc;
      art.alt = nextAlt;
    }
    return;
  }

  preview.classList.remove('is-tilting-in');
  void preview.offsetWidth;
  preview.classList.add('is-tilting-in');
  moodTiltTimer = window.setTimeout(() => {
    preview.classList.remove('is-tilting-in');
    moodTiltTimer = 0;
  }, 460);

  if (art) {
    art.classList.remove('is-crossfading');
    void art.offsetWidth;
    art.classList.add('is-crossfading');
    moodSwapTimer = window.setTimeout(() => {
      moodSwapTimer = 0;
      art.src = nextSrc;
      art.alt = nextAlt;
    }, 160);
    moodDoneTimer = window.setTimeout(() => {
      moodDoneTimer = 0;
      art.classList.remove('is-crossfading');
    }, 340);
  }
}

function initScrollEffects(): () => void {
  const progressBar = document.querySelector<HTMLElement>('[data-scroll-progress]');
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  const processSection = document.querySelector<HTMLElement>('#how');
  let rafId = 0;

  const applyScrollValues = () => {
    rafId = 0;
    if (reducedMotionQuery.matches) {
      if (progressBar) progressBar.style.width = '0%';
      if (hero) {
        hero.style.removeProperty('--hero-img-y');
        hero.style.removeProperty('--hero-h1-y');
        hero.style.removeProperty('--hero-h1-opacity');
      }
      if (processSection) {
        processSection.style.removeProperty('--process-scale');
      }
      return;
    }

    if (progressBar) {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
      const progress = maxScroll > 0 ? Math.min(Math.max(window.scrollY / maxScroll, 0), 1) : 0;
      progressBar.style.width = `${(progress * 100).toFixed(2)}%`;
    }

    if (hero) {
      const heroHeight = Math.max(hero.offsetHeight, 1);
      const heroProgress = Math.min(Math.max(window.scrollY / heroHeight, 0), 1);
      const imgY = heroProgress * 60;
      const h1Y = heroProgress * -24;
      const h1Opacity = 1 - heroProgress * 0.1;
      hero.style.setProperty('--hero-img-y', `${imgY.toFixed(2)}px`);
      hero.style.setProperty('--hero-h1-y', `${h1Y.toFixed(2)}px`);
      hero.style.setProperty('--hero-h1-opacity', h1Opacity.toFixed(3));
    }

    if (processSection) {
      const rect = processSection.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const total = vh + rect.height;
      const p = total > 0 ? Math.min(Math.max((vh - rect.top) / total, 0), 1) : 0;
      const scale = 1 + 0.04 * p;
      processSection.style.setProperty('--process-scale', scale.toFixed(4));
    }
  };

  const scheduleUpdate = () => {
    if (!rafId) {
      rafId = window.requestAnimationFrame(applyScrollValues);
    }
  };

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });

  const rootObserver = new ResizeObserver(scheduleUpdate);
  rootObserver.observe(document.body);

  applyScrollValues();
  return applyScrollValues;
}

function initCollectionTilt(): () => void {
  const cards = [...document.querySelectorAll<HTMLElement>('.invite-grid .invite-link')];

  const resetCard = (card: HTMLElement) => {
    card.classList.remove('is-tilting');
    card.style.removeProperty('--tilt-rx');
    card.style.removeProperty('--tilt-ry');
  };

  const resetAll = () => {
    for (const card of cards) resetCard(card);
  };

  for (const card of cards) {
    let tiltRaf = 0;
    let pendingRx = 0;
    let pendingRy = 0;

    const flushTilt = () => {
      tiltRaf = 0;
      if (reducedMotionQuery.matches || !finePointerQuery.matches) {
        resetCard(card);
        return;
      }
      card.classList.add('is-tilting');
      card.style.setProperty('--tilt-rx', `${pendingRx.toFixed(2)}deg`);
      card.style.setProperty('--tilt-ry', `${pendingRy.toFixed(2)}deg`);
    };

    const updateTilt = (event: PointerEvent) => {
      if (reducedMotionQuery.matches || !finePointerQuery.matches || event.pointerType === 'touch') {
        return;
      }
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.min(Math.max(((event.clientX - rect.left) / rect.width) * 2 - 1, -1), 1);
      const ny = Math.min(Math.max(((event.clientY - rect.top) / rect.height) * 2 - 1, -1), 1);
      pendingRx = -ny * 7;
      pendingRy = nx * 7;
      if (!tiltRaf) {
        tiltRaf = window.requestAnimationFrame(flushTilt);
      }
    };

    card.addEventListener('pointerenter', updateTilt);
    card.addEventListener('pointermove', updateTilt);
    card.addEventListener('pointerleave', () => {
      if (tiltRaf) {
        window.cancelAnimationFrame(tiltRaf);
        tiltRaf = 0;
      }
      resetCard(card);
    });
    card.addEventListener('pointercancel', () => {
      if (tiltRaf) {
        window.cancelAnimationFrame(tiltRaf);
        tiltRaf = 0;
      }
      resetCard(card);
    });
  }

  return resetAll;
}

function initScrollReveals(): () => void {
  const gridCards = [...document.querySelectorAll<HTMLElement>('.invite-grid article')];
  const processSection = document.querySelector<HTMLElement>('#how');
  const faqSection = document.querySelector<HTMLElement>('.faq');

  const revealImmediately = (el: HTMLElement, delayMs = 0) => {
    el.style.setProperty('--reveal-delay', `${delayMs}ms`);
    el.classList.add('is-revealed');
  };

  const revealAll = () => {
    for (const card of gridCards) revealImmediately(card, 0);
    if (processSection) processSection.classList.add('is-revealed');
    if (faqSection) faqSection.classList.add('is-revealed');
  };

  if (!('IntersectionObserver' in window) || reducedMotionQuery.matches) {
    revealAll();
    return revealAll;
  }

  let nextCardRevealAt = 0;
  const cardIndexMap = new Map<Element, number>(gridCards.map((el, idx) => [el, idx]));

  const gridObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => (cardIndexMap.get(a.target) ?? 0) - (cardIndexMap.get(b.target) ?? 0));

      for (const entry of visible) {
        const el = entry.target as HTMLElement;
        const now = performance.now();
        const scheduledAt = Math.max(now, nextCardRevealAt);
        const delay = Math.min(scheduledAt - now, 720);
        nextCardRevealAt = scheduledAt + 90;
        revealImmediately(el, Math.round(delay));
        gridObserver.unobserve(el);
      }
    },
    { threshold: 0.08, rootMargin: '0px 0px -12px 0px' },
  );

  for (const card of gridCards) {
    if (card.getBoundingClientRect().bottom < 0) {
      revealImmediately(card, 0);
    } else {
      gridObserver.observe(card);
    }
  }

  const sectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          (entry.target as HTMLElement).classList.add('is-revealed');
          sectionObserver.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -16px 0px' },
  );

  for (const section of [processSection, faqSection]) {
    if (!section) continue;
    if (section.getBoundingClientRect().bottom < 0) {
      section.classList.add('is-revealed');
    } else {
      sectionObserver.observe(section);
    }
  }

  const revealPassed = () => {
    let remaining = 0;
    for (const card of gridCards) {
      if (card.classList.contains('is-revealed') || card.hidden) continue;
      if (card.getBoundingClientRect().bottom < 0) {
        revealImmediately(card, 0);
        gridObserver.unobserve(card);
      } else {
        remaining += 1;
      }
    }
    for (const section of [processSection, faqSection]) {
      if (!section || section.classList.contains('is-revealed')) continue;
      if (section.getBoundingClientRect().bottom < 0) {
        section.classList.add('is-revealed');
        sectionObserver.unobserve(section);
      } else {
        remaining += 1;
      }
    }
    if (remaining === 0) {
      window.removeEventListener('scroll', revealPassed);
    }
  };

  window.addEventListener('scroll', revealPassed, { passive: true });
  revealPassed();

  return () => {
    window.removeEventListener('scroll', revealPassed);
    gridObserver.disconnect();
    sectionObserver.disconnect();
    revealAll();
  };
}

function initFaqAccordion(): () => void {
  const detailsList = [...document.querySelectorAll<HTMLDetailsElement>('.faq details')];

  const syncReducedMotion = () => {
    for (const details of detailsList) {
      if (reducedMotionQuery.matches) {
        details.classList.toggle('is-open', details.open);
      }
    }
  };

  for (const details of detailsList) {
    const summary = details.querySelector('summary');
    const panel = details.querySelector<HTMLElement>('.faq-panel');
    if (!summary || !panel) continue;

    if (details.open) {
      details.classList.add('is-open');
    }

    let closeTimer = 0;
    let internalToggle = false;

    summary.addEventListener('click', (event) => {
      if (reducedMotionQuery.matches) return;
      event.preventDefault();

      if (closeTimer) {
        window.clearTimeout(closeTimer);
        closeTimer = 0;
      }

      if (!details.open) {
        internalToggle = true;
        details.classList.remove('is-open');
        details.open = true;
        void panel.offsetHeight;
        details.classList.add('is-open');
        window.setTimeout(() => {
          internalToggle = false;
        }, 0);
      } else {
        details.classList.remove('is-open');
        closeTimer = window.setTimeout(() => {
          closeTimer = 0;
          if (!details.classList.contains('is-open')) {
            internalToggle = true;
            details.open = false;
            window.setTimeout(() => {
              internalToggle = false;
            }, 0);
          }
        }, 250);
      }
    });

    details.addEventListener('toggle', () => {
      if (internalToggle) return;
      if (details.open) {
        details.classList.add('is-open');
      } else {
        details.classList.remove('is-open');
      }
    });
  }

  return syncReducedMotion;
}

function initHomeSections(): void {
  const syncScroll = initScrollEffects();
  const resetTilt = initCollectionTilt();
  const revealAll = initScrollReveals();
  const syncFaq = initFaqAccordion();

  reducedMotionQuery.addEventListener('change', () => {
    syncScroll();
    syncFaq();
    if (reducedMotionQuery.matches) {
      resetTilt();
      revealAll();
    }
  });
  document.documentElement.classList.add('js');
}

initHomeSections();
