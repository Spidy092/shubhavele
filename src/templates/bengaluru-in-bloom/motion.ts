export const clamp = (value: number) => Math.max(0, Math.min(1, value));

// Scrub paused Web Animations. Only a moving section needs new frame times.
function sequence() {
  const tracks: { animation: Animation; from: number; to: number }[] = [];

  function add(element: Element, frames: Keyframe[], from = 0, to = 1, easing = 'ease-out') {
    const animation = element.animate(frames, { duration: 1000, easing, fill: 'both' });
    animation.pause();
    animation.currentTime = 0;
    tracks.push({ animation, from, to });
  }

  let lastProgress = -1;
  function seek(progress: number) {
    if (lastProgress === progress) return;
    const previous = lastProgress;
    lastProgress = progress;
    for (const { animation, from, to } of tracks) {
      if ((progress <= from && previous <= from) || (progress >= to && previous >= to)) continue;
      animation.currentTime = clamp((progress - from) / (to - from)) * 1000;
    }
  }

  return { add, seek, cancel: () => tracks.forEach(track => track.animation.cancel()) };
}

export function gardenEntrance(garden: HTMLElement) {
  const scene = sequence();
  const find = (selector: string) => garden.querySelector<HTMLElement>(selector)!;
  const day = find('.bloom-day');
  const sparks = find('.bloom-sparks');

  scene.add(find('.bloom-copy'), [
    { transform: 'translateY(0)', opacity: 1 },
    { transform: 'translateY(-18%)', opacity: 0 },
  ], .07, .45, 'ease-in');
  scene.add(find('.bloom-unseal .bloom-medal'), [
    { transform: 'translateY(0) rotate(0) scale(1)', opacity: 1 },
    { transform: 'translateY(-24px) rotate(-31deg) scale(1.23)', opacity: 1, offset: .62 },
    { transform: 'translateY(-45px) rotate(-40deg) scale(.85)', opacity: 0 },
  ], 0, .32, 'ease-in-out');
  scene.add(find('.bloom-ribbon'), [{opacity:1}, {opacity:0}], .025, .16);
  scene.add(find('[data-bloom-skip]'), [{opacity:1}, {opacity:0}], .30, .435);
  garden.querySelectorAll('.bloom-wing').forEach((wing, index) => {
    scene.add(wing, [
      {transform:'rotateY(0deg)'},
      {transform:`rotateY(${index ? 101 : -101}deg)`},
    ], .105, .71, 'cubic-bezier(.48,0,.5,1)');
  });
  scene.add(find('.bloom-windows'), [
    {opacity:.04}, {opacity:1, offset:.54}, {opacity:0},
  ], 0, .74, 'linear');
  scene.add(find('.bloom-reflections'), [
    {transform:'translateX(-1%) scaleX(.8)', opacity:.1},
    {opacity:.95},
    {transform:'translateX(1%) scale(1.1)', opacity:0},
  ], .04, .62, 'linear');
  garden.querySelectorAll('.bloom-fanlight path').forEach(path => scene.add(path, [
    {strokeDashoffset:1, opacity:0}, {strokeDashoffset:.83, opacity:1, offset:.2},
    {strokeDashoffset:0, opacity:1, offset:.76}, {strokeDashoffset:0, opacity:0},
  ], .035, .5, 'linear'));

  // Each light follows its own shallow curve from the wax seal to the trees.
  for (let i = 0; i < 32; i++) {
    const light = document.createElement('i');
    sparks.append(light);
    const angle = i * 2.4;
    const x = Math.sin(angle) * 47;
    const y = 30 + (i * 17) % 54;
    const delay = (i % 8) * .017;
    scene.add(light, [
      {transform:'translate(0,0) scale(0)', opacity:0},
      {transform:`translate(${x * .35 + Math.cos(angle) * 8}vw,-${y * .41}svh) scale(1)`, opacity:1, offset:.41},
      {transform:`translate(${x}vw,-${y}svh) scale(.45)`, opacity:0},
    ], .015 + delay, .53 + delay, 'linear');
  }

  // One aperture for the whole daylight painting. The brass rim follows
  // the same curve, set just outside the picture by a few pixels.
  function aperture(rim: number) {
    return [
      {clipPath:'inset(70svh 50% calc(100% - 103svh) round 0px)'},
      {clipPath:`inset(calc(30svh - ${rim}px) calc(30% - ${rim}px) calc(100% - 109svh) round 50% 50% 0 0 / 35svh 35svh 0 0)`, offset:.43},
      {clipPath:`inset(-14svh calc(-4% - ${rim}px) calc(100% - 105svh) round 50% 50% 0 0 / 28svh 28svh 0 0)`, offset:.83},
      {clipPath:'inset(0 0 0 0 round 0px)'},
    ];
  }
  scene.add(find('.bloom-arch'), aperture(5), .38, .87, 'ease-in-out');
  scene.add(day, aperture(0), .38, .87, 'ease-in-out');
  scene.add(find('.bloom-letter'), [
    {transform:'perspective(1400px) translateY(110%) rotateX(55deg)', opacity:0},
    {transform:'perspective(1400px) translateY(53%) rotateX(24deg)', opacity:1, offset:.44},
    {transform:'perspective(1400px) translateY(0) rotateX(0)', opacity:1},
  ], .59, 1, 'cubic-bezier(.25,.62,.32,1)');
  scene.add(find('.bloom-letter h2'), [
    {opacity:0, transform:'translateY(12px)'}, {opacity:1, transform:'none'},
  ], .625, .805);

  let daylight = false;
  return {
    seek(progress: number) {
      scene.seek(progress);
      const showDay = progress >= .9;
      if (daylight !== showDay) {
        daylight = showDay;
        garden.classList.toggle('is-day', daylight);
      }
    },
    cancel() {
      scene.cancel();
      sparks.replaceChildren();
      garden.classList.remove('is-day');
    },
  };
}

// All positions are measured on layout changes. During scroll we only read
// scrollY and move the tracks that intersect the current viewport.
export function scrollScenes(root: HTMLElement) {
  const sections: {
    anchor: HTMLElement; motion: ReturnType<typeof sequence>;
    start: number; distance: number;
  }[] = [];
  function register(anchor: HTMLElement) {
    const motion = sequence();
    sections.push({anchor, motion, start:0, distance:1});
    return motion.add;
  }

  // Watch the full line and clip only the inner span. This lets the word
  // finish when scrolling stops without changing the observed area.
  const ink = new IntersectionObserver(entries => {
    for (const entry of entries) {
      entry.target.classList.toggle('bloom-writing', entry.isIntersecting);
    }
  });
  const handwriting = root.querySelectorAll('.bloom-signature, .bloom-summary h2');
  handwriting.forEach(el => ink.observe(el));

  const story = root.querySelector<HTMLElement>('.bloom-story');
  if (story) {
    const card = story.querySelector<HTMLElement>('.bloom-postcard')!;
    const add = register(card);
    add(card, [
      {transform:'perspective(1100px) translateY(85px) rotateX(-21deg) rotate(7deg)'},
      {transform:'perspective(1100px) translateY(0) rotateX(0) rotate(-1.5deg)'},
    ], 0, .62);
    const photo = card.querySelector('.bloom-photo');
    if (photo) add(photo, [
      {transform:'translate(9%,34%) rotate(10deg)', opacity:.1},
      {transform:'translate(0,0) rotate(-3deg)', opacity:1},
    ], .24, .57);
  }

  const summary = root.querySelector<HTMLElement>('.bloom-summary')!;
  const introduce = register(summary);
  root.querySelectorAll('.bloom-fronds img').forEach((branch, index) => {
    const scale = index ? .84 : 1;
    introduce(branch, [
      {transform:`rotate(-14deg) translateY(-15%) scale(${scale * .88})`},
      {transform:`rotate(1deg) translateY(0%) scale(${scale})`, offset:.55},
      {transform:`rotate(5deg) translateY(8%) scale(${scale})`},
    ]);
  });
  summary.querySelectorAll('li').forEach((entry, index) => {
    const delay = Math.min(index, 6) * .035;
    introduce(entry, [
      {transform:'translateY(38px)'}, {transform:'none'},
    ], .14 + delay, .46 + delay);
  });
  const portrait = summary.querySelector('.bloom-photo');
  if (portrait) introduce(portrait, [
    {transform:'translateY(18%) rotate(-8deg) scale(.94)'},
    {transform:'translateY(0) rotate(3deg) scale(1)', offset:.58},
    {transform:'translateY(-5%) rotate(1.5deg) scale(1)'},
  ]);

  for (const event of root.querySelectorAll<HTMLElement>('.bloom-event')) {
    const add = register(event);
    add(event.querySelector('.bloom-thread')!, [
      {transform:'scaleY(0)'}, {transform:'scaleY(1)'},
    ], .09, .77, 'linear');
    add(event.querySelector('.bloom-vignette')!, [
      {transform:'rotate(-13deg) scale(.62)', opacity:.12},
      {transform:'rotate(0) scale(1)', opacity:1},
    ], .02, .36);
    add(event.querySelector('h3')!, [
      {transform:'translateX(28px)'}, {transform:'none'},
    ], .025, .25);
    event.querySelectorAll('.bloom-spray').forEach(spray => {
      add(spray, [{transform:'rotate(42deg) scale(.38)'}, {transform:'none'}], .14, .57);
    });
    event.querySelectorAll('.bloom-lantern').forEach((lamp, index) => {
      const tilt = index % 2 ? 20 : -20;
      add(lamp, [tilt,-tilt*.6,tilt*.34,0].map(angle => ({transform:`rotate(${angle}deg)`})), .16, .77, 'ease-in-out');
    });
    event.querySelectorAll('.bloom-steam').forEach((steam,index) => {
      add(steam, [{strokeDashoffset:.74,opacity:0}, {strokeDashoffset:0,opacity:1}, {strokeDashoffset:-1,opacity:0}], .15 + index * .05, .87, 'linear');
    });
    event.querySelectorAll('.bloom-bouquet,.bloom-leaf').forEach(subject => {
      add(subject, [{transform:'scaleY(.12) rotate(-18deg)'}, {transform:'none'}], .14, .53);
    });
    event.querySelectorAll('.bloom-photo').forEach(photo => {
      add(photo, [{transform:'rotate(-8deg) translateY(10%)'}, {transform:'none'}], .25, .68);
    });
  }

  const finale = root.querySelector<HTMLElement>('.bloom-finale')!;
  const close = register(finale);
  close(finale.querySelector('.bloom-nightfall')!, [{transform:'scale(1.18)'}, {transform:'none'}], 0, .85);
  const lastPhoto = finale.querySelector('.bloom-photo');
  if (lastPhoto) close(lastPhoto, [
    {transform:'translateY(15%) rotate(9deg)'}, {transform:'translateY(0) rotate(-3deg)'},
  ], 0, .49);
  const lastCard = finale.querySelector<HTMLElement>('.bloom-closing')!;
  const sign = register(lastCard);
  sign(lastCard, [{transform:'perspective(900px) rotateX(22deg) translateY(84px)'}, {transform:'none'}], 0, .45);
  sign(lastCard.querySelector('.bloom-medal')!, [
    {transform:'rotate(-45deg) scale(1.65)', opacity:0}, {transform:'none', opacity:1},
  ], .04, .31);

  return {
    measure(day: HTMLElement, dayStart: number) {
      for (const section of sections) {
        let top = 0;
        let ancestor: HTMLElement | null = section.anchor;
        while (ancestor && ancestor !== day) {
          top += ancestor.offsetTop;
          ancestor = ancestor.offsetParent as HTMLElement | null;
        }
        if (ancestor === day) top += dayStart;
        section.start = top - innerHeight;
        section.distance = innerHeight + Math.min(section.anchor.offsetHeight, innerHeight);
      }
    },
    seek(y: number) {
      for (const section of sections) {
        const progress = clamp((y - section.start) / section.distance);
        section.motion.seek(progress);
      }
    },
    cancel() {
      ink.disconnect();
      handwriting.forEach(el => el.classList.remove('bloom-writing'));
      sections.forEach(section => section.motion.cancel());
    },
  };
}
