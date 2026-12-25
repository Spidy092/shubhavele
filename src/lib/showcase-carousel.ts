const SECONDS_PER_CARD = 4; // ~4s front-and-centre per card regardless of card count
const RESUME_DELAY_MS = 3000;
const STEP_DURATION_MS = 360;
const DRAG_DEG_PER_PX = 0.42; // 100px drag = 42deg (> 1 card step)
const DRAG_THRESHOLD_PX = 6;

function computeRingRadius(cardWidth: number, stepCount: number): number {
  return (cardWidth / 2) / Math.tan(Math.PI / stepCount);
}

function getFrontIndex(angleDeg: number, stepCount: number, stepDeg: number): number {
  const normalized = (((-angleDeg) % 360) + 360) % 360;
  return Math.round(normalized / stepDeg) % stepCount;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function initShowcaseCarousel(showcase: HTMLElement): void {
  const stage = showcase.querySelector<HTMLElement>('[data-showcase-stage]');
  const ring = showcase.querySelector<HTMLElement>('[data-showcase-ring]');
  const controls = showcase.querySelector<HTMLElement>('[data-showcase-controls]');
  const status = showcase.querySelector<HTMLElement>('[data-showcase-status]');
  const motionBtn = showcase.querySelector<HTMLButtonElement>('[data-showcase-motion]');
  const prevBtn = showcase.querySelector<HTMLButtonElement>('[data-showcase-prev]');
  const nextBtn = showcase.querySelector<HTMLButtonElement>('[data-showcase-next]');
  const cards = [...showcase.querySelectorAll<HTMLElement>('[data-showcase-card]')];

  if (!stage || !ring || !controls || !status || !motionBtn || !prevBtn || !nextBtn || cards.length < 2) {
    return;
  }

  const stepCount = cards.length;
  const stepDeg = 360 / stepCount;
  const autoDegPerSec = -(stepDeg / SECONDS_PER_CARD);

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active = false;
  let rafId = 0;
  let lastTime = 0;
  let ringAngle = 0;
  let currentFront = 0;
  let isHovered = false;
  let isFocusedWithin = false;
  let isDragging = false;
  let isPaused = false;
  let isUserPaused = false;
  let resumeTimer = 0;
  let stopStaticFocusReveal: (() => void) | null = null;

  let animatingStep = false;
  let targetStep = 0;
  let stepStartAngle = 0;
  let stepTargetAngle = 0;
  let stepStartTime = 0;

  let activePointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartAngle = 0;
  let dragMoved = 0;
  let suppressNextClick = false;

  const updateRadius = () => {
    if (!active) return;
    const cardWidth = cards[0].offsetWidth;
    if (cardWidth > 0) {
      ring.style.setProperty('--ring-r', `${computeRingRadius(cardWidth, stepCount).toFixed(2)}px`);
    }
  };

  const syncFrontState = (force = false) => {
    const nextFront = getFrontIndex(ringAngle, stepCount, stepDeg);
    if (!force && nextFront === currentFront) return;
    currentFront = nextFront;
    ring.dataset.frontIndex = String(currentFront);
    for (let i = 0; i < cards.length; i += 1) {
      cards[i].dataset.front = i === currentFront ? 'true' : 'false';
    }
    const name = cards[currentFront]?.dataset.showcaseName ?? '';
    status.textContent = `Showing ${name} — ${currentFront + 1} of ${stepCount}`;
  };

  const renderAngle = () => {
    ring.style.setProperty('--ring-angle', `${ringAngle.toFixed(3)}deg`);
    syncFrontState();
  };

  const clearResumeTimer = () => {
    if (resumeTimer) {
      window.clearTimeout(resumeTimer);
      resumeTimer = 0;
    }
  };

  const scheduleResume = () => {
    clearResumeTimer();
    isPaused = true;
    resumeTimer = window.setTimeout(() => {
      resumeTimer = 0;
      isPaused = false;
    }, RESUME_DELAY_MS);
  };

  const setManualStatus = (manual: boolean) => {
    const mode = manual ? 'polite' : 'off';
    if (status.getAttribute('aria-live') !== mode) status.setAttribute('aria-live', mode);
  };

  const syncMotionControl = () => {
    motionBtn.textContent = isUserPaused ? 'Play rotation' : 'Pause rotation';
  };

  const startStepTo = (nextStep: number) => {
    setManualStatus(true);
    targetStep = nextStep;
    stepStartAngle = ringAngle;
    stepTargetAngle = -targetStep * stepDeg;
    stepStartTime = performance.now();
    animatingStep = true;
    scheduleResume();
  };

  const stepBy = (delta: number) => {
    if (!active) return;
    const baseStep = animatingStep ? targetStep : Math.round(-ringAngle / stepDeg);
    startStepTo(baseStep + delta);
  };

  const tick = (now: number) => {
    if (!active) return;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0;
    lastTime = now;

    if (animatingStep) {
      const progress = Math.min((now - stepStartTime) / STEP_DURATION_MS, 1);
      ringAngle = stepStartAngle + (stepTargetAngle - stepStartAngle) * easeOutCubic(progress);
      if (progress >= 1) {
        ringAngle = stepTargetAngle;
        animatingStep = false;
      }
      renderAngle();
    } else if (!isUserPaused && !isHovered && !isFocusedWithin && !isDragging && !isPaused) {
      setManualStatus(false);
      ringAngle += autoDegPerSec * dt;
      renderAngle();
    }

    rafId = window.requestAnimationFrame(tick);
  };

  const activate = () => {
    if (active) return;
    stopStaticFocusReveal?.();
    active = true;
    showcase.classList.add('carousel-active');
    controls.hidden = false;
    motionBtn.hidden = false;
    syncMotionControl();
    setManualStatus(false);
    isFocusedWithin = stage.contains(document.activeElement) || controls.contains(document.activeElement);
    lastTime = 0;
    updateRadius();
    renderAngle();
    syncFrontState(true);
    rafId = window.requestAnimationFrame(tick);
  };

  const deactivate = () => {
    if (!active) return;
    active = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    clearResumeTimer();
    isHovered = false;
    isFocusedWithin = false;
    isDragging = false;
    isPaused = false;
    animatingStep = false;
    const focused = document.activeElement;
    const focusWillBeHidden = motionBtn === focused || controls.contains(focused);
    const focusCard = focusWillBeHidden ? cards[currentFront] : cards.find(card => card.contains(focused));
    showcase.classList.remove('carousel-active', 'is-dragging');
    controls.hidden = true;
    motionBtn.hidden = true;
    setManualStatus(false);
    ring.style.removeProperty('--ring-angle');
    ring.style.removeProperty('--ring-r');
    if (focusCard) {
      if (focusWillBeHidden) focusCard.focus({ preventScroll: true });
      // The mobile ring can expand across multiple layouts when changed to a
      // static grid (including delayed images). Keep only the focused card in
      // view while that layout settles; stop on any new visitor navigation.
      stopStaticFocusReveal?.();
      const inputEvents = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'pagehide'] as const;
      const stop = () => {
        revealObserver.disconnect();
        focusCard.removeEventListener('focusout', stop);
        for (const type of inputEvents) window.removeEventListener(type, stop);
        if (stopStaticFocusReveal === stop) stopStaticFocusReveal = null;
      };
      const reveal = () => {
        if (active || !reducedMotionQuery.matches || !focusCard.contains(document.activeElement)) {
          stop();
          return;
        }
        const rect = focusCard.getBoundingClientRect();
        if (rect.top < 6 || rect.bottom > innerHeight - 6) {
          const inset = Math.max(8, (innerHeight - rect.height) / 2);
          window.scrollTo({ top: window.scrollY + rect.top - inset, behavior: 'instant' });
        }
      };
      const revealObserver = new ResizeObserver(reveal);
      stopStaticFocusReveal = stop;
      focusCard.addEventListener('focusout', stop, { once: true });
      for (const type of inputEvents) window.addEventListener(type, stop, { once: true, passive: true });
      revealObserver.observe(ring);
      revealObserver.observe(focusCard);
    }
  };

  motionBtn.addEventListener('click', () => {
    if (!active) return;
    isUserPaused = !isUserPaused;
    clearResumeTimer();
    isPaused = false;
    syncMotionControl();
    setManualStatus(isUserPaused);
  });
  // Stop on keyboard entry until a visitor explicitly requests rotation again.
  // Pointer clicks retain their existing transient hover/step behavior.
  showcase.addEventListener('focusin', (event) => {
    if (!active || !(event.target instanceof HTMLElement) || !event.target.matches(':focus-visible')) return;
    isUserPaused = true;
    syncMotionControl();
    setManualStatus(true);
  });

  prevBtn.addEventListener('click', () => stepBy(-1));
  nextBtn.addEventListener('click', () => stepBy(1));

  stage.addEventListener('pointerenter', (event) => {
    if (!active || event.pointerType === 'touch') return;
    isHovered = true;
    clearResumeTimer();
  });

  stage.addEventListener('pointerleave', (event) => {
    if (!active || event.pointerType === 'touch') return;
    isHovered = false;
    scheduleResume();
  });

  stage.addEventListener('focusin', (event) => {
    if (!active) return;
    isFocusedWithin = true;
    clearResumeTimer();
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-showcase-card]') : null;
    if (target) {
      const idx = Number(target.dataset.showcaseCard);
      if (Number.isFinite(idx) && idx !== currentFront) {
        const currentStep = animatingStep ? targetStep : Math.round(-ringAngle / stepDeg);
        const currentMod = ((currentStep % stepCount) + stepCount) % stepCount;
        let diff = idx - currentMod;
        if (diff > stepCount / 2) diff -= stepCount;
        if (diff < -stepCount / 2) diff += stepCount;
        startStepTo(currentStep + diff);
      }
    }
  });

  stage.addEventListener('focusout', (event) => {
    if (!active) return;
    const nextTarget = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (!nextTarget || !stage.contains(nextTarget)) {
      isFocusedWithin = false;
      scheduleResume();
    }
  });

  // Keep automatic motion still while a keyboard user operates either arrow.
  controls.addEventListener('focusin', () => {
    if (!active) return;
    isFocusedWithin = true;
    clearResumeTimer();
  });
  controls.addEventListener('focusout', (event) => {
    if (!active) return;
    const nextTarget = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (!nextTarget || (!controls.contains(nextTarget) && !stage.contains(nextTarget))) {
      isFocusedWithin = false;
      scheduleResume();
    }
  });

  stage.addEventListener('pointerdown', (event) => {
    if (!active) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    activePointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragStartAngle = ringAngle;
    dragMoved = 0;
    animatingStep = false;
  });

  stage.addEventListener('pointermove', (event) => {
    if (!active || event.pointerId !== activePointerId) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;

    if (!isDragging) {
      if (Math.abs(dx) > DRAG_THRESHOLD_PX && Math.abs(dx) >= Math.abs(dy)) {
        isDragging = true;
        setManualStatus(true);
        dragMoved = Math.abs(dx);
        clearResumeTimer();
        showcase.classList.add('is-dragging');
        try {
          stage.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture may fail in synthetic tests; drag tracking still works.
        }
      } else if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        activePointerId = null;
        return;
      }
    }

    if (isDragging) {
      dragMoved = Math.max(dragMoved, Math.abs(dx));
      ringAngle = dragStartAngle + dx * DRAG_DEG_PER_PX;
      renderAngle();
    }
  });

  const endDrag = (event: PointerEvent) => {
    if (event.pointerId !== activePointerId) return;
    activePointerId = null;
    if (isDragging) {
      isDragging = false;
      showcase.classList.remove('is-dragging');
      suppressNextClick = dragMoved > DRAG_THRESHOLD_PX;
      if (suppressNextClick) {
        window.setTimeout(() => {
          suppressNextClick = false;
        }, 0);
      }
      scheduleResume();
    }
  };

  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.addEventListener(
    'click',
    (event) => {
      if (suppressNextClick) {
        event.preventDefault();
        event.stopPropagation();
        suppressNextClick = false;
      }
    },
    true,
  );

  const resizeObserver = new ResizeObserver(updateRadius);
  resizeObserver.observe(stage);
  window.addEventListener('resize', updateRadius, { passive: true });

  const syncMotionPreference = () => {
    if (reducedMotionQuery.matches) {
      deactivate();
    } else {
      activate();
    }
  };

  reducedMotionQuery.addEventListener('change', syncMotionPreference);
  syncMotionPreference();
}

for (const showcase of document.querySelectorAll<HTMLElement>('[data-showcase]')) {
  initShowcaseCarousel(showcase);
}
