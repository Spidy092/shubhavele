import { gsap } from 'gsap';

export function animateWeddingOpening(scene: HTMLElement, seconds: number) {
  const ornaments = scene.querySelectorAll<HTMLElement>('.wedding-ornaments span');
  const artwork = scene.querySelector('img');
  if (!artwork || !seconds) return;

  const context = gsap.context(() => {
    const timeline = gsap.timeline({ defaults: { ease: 'power2.inOut' } });
    switch (scene.dataset.scene) {
      case 'jasmine':
        timeline.fromTo(ornaments, { opacity: 1, x: 0 }, {
          opacity: 0, x: index => scene.clientWidth * (index < 3 ? -.22 : .22),
          rotation: index => index < 3 ? -24 : 24, stagger: { each: .055, from: 'center' },
          duration: seconds * .72,
        });
        break;
      case 'garlands':
        timeline.fromTo(ornaments, { opacity: 1, yPercent: 0 }, {
          opacity: 0, yPercent: -135, rotation: index => index < 3 ? -18 : 18,
          stagger: { each: .055, from: 'center' }, duration: seconds * .68,
        });
        break;
      case 'envelope':
        timeline.fromTo(ornaments[1], { opacity: 1, scale: 1 }, {
          opacity: 0, scale: 1.35, duration: seconds * .24,
        }).fromTo(ornaments[0], { opacity: 1, rotateX: 0 }, {
          opacity: 0, rotateX: 105, duration: seconds * .7,
        }, '<.11');
        break;
      case 'thread':
        timeline.fromTo([ornaments[2], ornaments[3]], { opacity: 1, xPercent: 0, y: 0 }, {
          opacity: 0, xPercent: index => index === 0 ? -85 : 85, y: 28, duration: seconds * .38, ease: 'power2.out',
        }).fromTo([ornaments[0], ornaments[1]], { opacity: 1, xPercent: 0, rotateY: 0 }, {
          opacity: 0, xPercent: index => index === 0 ? -100 : 100,
          rotateY: index => index === 0 ? -40 : 40, duration: seconds * .78,
        }, '<.20');
        break;
      case 'devotion':
        timeline.fromTo(artwork, { filter: 'brightness(.72)' }, {
          filter: 'brightness(1)', duration: seconds, ease: 'sine.out',
        });
        timeline.fromTo(ornaments, { opacity: 0, scale: .38 }, {
          keyframes: [{ opacity: .65, scale: .9 }, { opacity: 0, scale: 1.35 }],
          duration: seconds * .7, stagger: .11,
        }, 0);
        break;
      case 'lamps':
        timeline.fromTo(artwork, { filter: 'brightness(.78)' }, {
          filter: 'brightness(1.05)', duration: seconds * .58, ease: 'sine.out',
        }).to(artwork, { filter: 'brightness(1)', duration: seconds * .4 });
        timeline.fromTo(ornaments, { opacity: 0, scale: .24 }, {
          keyframes: [{ opacity: .85, scale: 1 }, { opacity: 0, scale: 1.24 }],
          stagger: .1, duration: seconds * .8,
        }, 0);
        break;
      case 'kolam':
        timeline.fromTo(ornaments, { opacity: 0, scale: .65 }, {
          keyframes: [{ opacity: .95, scale: 1 }, { opacity: 0, scale: 1 }],
          stagger: .07, duration: seconds * .52,
        });
        break;
    }
    timeline.fromTo(artwork, { scale: 1.055 }, { scale: 1, ease: 'power2.out', duration: seconds }, 0);
  }, scene);
  return () => context.revert();
}

export function animatePetalFallback(layer: HTMLElement) {
  const colors = ['#b53c60', '#e27a37', '#df83a0', '#d39325'];
  const petals = Array.from({ length: 16 }, (_, index) => {
    const petal = document.createElement('span');
    petal.style.setProperty('--petal-color', colors[index % colors.length]);
    return petal;
  });
  layer.append(...petals);
  const clear = () => petals.forEach(petal => petal.remove());
  const timeline = gsap.timeline({ onComplete: clear });
  const spread = Math.min(layer.clientWidth * .42, 290);
  timeline.fromTo(petals, { opacity: 1, scale: .4 }, {
    opacity: 1, scale: 1, x: () => gsap.utils.random(-spread, spread),
    y: () => gsap.utils.random(-layer.clientHeight * .63, -45),
    rotation: () => gsap.utils.random(-170, 170), duration: .65, ease: 'power3.out', stagger: .012,
  }).to(petals, { opacity: 0, y: '+=85', rotation: '+=80', duration: .75, ease: 'sine.in' }, '-=.14');
  return () => {
    timeline.kill();
    clear();
  };
}
