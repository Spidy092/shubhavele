# Motion system

The implemented guest sequence uses a scene type and duration from the Zod schema, separates ornament layers in the DOM, and switches them using one opened state. Applied primitives include hinge rotation for doors or book leaf, pair translation for clouds, light/opacity for threshold, an image hover transform, and opt-in audio. Reduced motion removes transition duration. Direct links preserve access without JavaScript.

| Future reusable effect | Spec and fallback |
|---|---|
| Curtain or envelope | Translate two panels or hinge a single flap. Apply final state immediately with reduced motion. |
| Petals and particles | Small finite transform/opacity overlay. Remove after completion. Omit for reduced motion and low data. |
| Text reveal | Keep the complete heading in one readable and accessible DOM node. If needed, fade a group once. |
| Parallax and scroll narrative | Prefer progressive CSS on ornament only. Keep layout and text present without support. |
| Scene transition | Crossfade plates without remounting content. Cancel on a new selection. |
| Gestures | Pointer enhancement only. Provide labeled canonical button and keyboard behavior. |

These future effects are design specifications. They have no production implementation in this release. Each new pattern must prove a use on a flagship before widening schema support.
