# Creative engineering comparison

Checked 2026-11-30. Runtime size and complexity are relative and depend on the chosen build. Measure before adopting.

| Technology | Use and trade-off | Decision |
|---|---|---|
| CSS and native SVG | No extra scripting library. Responsive ornaments and transitions that preserve HTML text | Use now. [MDN CSS](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Performance/CSS) |
| Web Animations API | Native timelines and cancellation, extra control surface to maintain | Consider sequenced scenes. [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API) |
| Motion for React | Gestures and layout motion, React and import cost | Defer. [Bundle guide](https://motion.dev/docs/react-reduce-bundle-size) |
| GSAP | Rich timelines and scroll controls, licensed runtime | Consider for multi-scene work. [License](https://gsap.com/community/standard-license/) |
| Scroll-driven CSS | Progressive enhancement for decorative layers, native compatibility varies | Defer. [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations) |
| Rive and Lottie | Play authored vector scenes, requires asset/runtime and accessible DOM overlay | Defer. [Rive](https://rive.app/pricing) · [Lottie](https://github.com/airbnb/lottie-web) |
| Canvas and WebGL | High-volume particles or scene rendering, no native meaningful text | Defer. [Canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) |
| Three.js and React Three Fiber | 3D lighting, camera and scene graph, GPU/fallback and framework costs | Defer. [Three.js](https://threejs.org/docs/) · [R3F](https://r3f.docs.pmnd.rs/getting-started/introduction) |
| Web Audio | Dynamic sound scheduling, browser user-gesture rules apply | HTML audio fits the demo. [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) |
| Video | Cinematographic precision, heavier assets, captions and fallback needs | Defer. [MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/video) |
