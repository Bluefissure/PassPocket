# PassPocket Design Rules

PassPocket should feel like a polished wallet-pass product, not an MVP form or admin dashboard. Keep the UI calm, compact, precise, and focused on creating a pass.

## Product Direction

- Use platform-neutral language. Prefer "Wallet Pass Generator" over Apple-only wording unless the UI is specifically about Apple Wallet behavior.
- Do not add AI, agent, chat, or assistant framing unless the product actually implements that feature.
- The first screen should be the pass creation workflow, not a landing page.
- Keep copy short and literal: "Create pass", "Logo image", "Background image", "Barcode value".

## Layout

- Use a clear two-column desktop layout when useful: form on the left, live preview on the right.
- On mobile, keep the form first and make controls concise because the preview may be below the fold.
- Use cards/panels only for real grouped surfaces: form, live preview, status messages.
- Do not nest cards inside cards or add decorative dashboard sections.
- Touch targets should be at least `44px` tall.

## Wallet Preview Accuracy

The live preview must track the backend-generated pass structure. If backend pass JSON or asset behavior changes, update the preview in the same change.

- Logo image and background/strip image are separate assets.
- If no logo is uploaded, do not show a logo placeholder and do not reserve extra visual space.
- If no background is uploaded, use the same default fixed color/asset behavior as the backend.
- The uploaded background/strip image should be slim and match Wallet strip proportions.
- The large card name should be placed where Wallet renders it for the current pass layout.
- Do not show fake labels such as "Barcode placeholder".
- Barcode visuals in preview may be placeholders, but they must look believable and must not imply they encode the actual value unless they do.
- Do not show barcode alt text/value under the actual pass barcode unless explicitly requested.

## Upload Controls

- Upload controls should be concise rows, not tall drop zones.
- The whole upload row may be clickable; do not add redundant "Choose" buttons if the whole row opens the picker.
- Show selected filename immediately in the upload row so mobile users can confirm success without scrolling to preview.
- Keep logo and background upload labels distinct:
  - `Logo image`: header image beside the title.
  - `Background image`: wide strip behind the card text.
- Validate type and size inline with clear recovery copy.

## Typography

- Use the app sans-serif stack. Keep text legible and restrained.
- Use Title Case for short section/eyebrow labels unless there is a strong reason for uppercase.
- Avoid viewport-scaled font sizes. Use fixed responsive breakpoints or clamps only for preview text that must fit.
- Text must not overflow controls, cards, or the Wallet preview.

## Color And Surfaces

- Use neutral backgrounds, white/light panels, subtle borders, and one restrained accent color.
- Avoid Bootstrap blue, admin-dashboard palettes, heavy gradients, glassmorphism, decorative blobs, and novelty effects.
- Uploaded light backgrounds need a tint in both backend-generated strip assets and live preview if white text is overlaid.
- Keep contrast accessible for labels, values, buttons, notices, and preview text.

## Components And States

- Forms need visible labels and concise helper text where it prevents mistakes.
- Primary action should be stable in width and show a spinner/loading state.
- Disabled submit must explain what is missing nearby.
- Success should confirm the pass was created and downloaded.
- Errors should be close to the action or field and explain how to recover.
- Loading, success, empty, and error states should not shift layout abruptly.

## Things To Avoid

- AI/agent sections without actual AI behavior.
- Marketing hero layouts for the app workflow.
- Generic browser-default form styling.
- Repeated decorative cards.
- Redundant visible buttons inside clickable upload rows.
- Fake preview text that calls itself fake.
- Backend/frontend preview drift.
- Raw stack traces or backend internals in user-facing UI.
- Fixed labels like `CARD` unless the user can configure them.

## Final Checklist

Before submitting UI code:

- The UI looks like a polished wallet-pass product.
- The preview matches backend pass structure and asset behavior.
- Logo/background uploads are separate and immediately confirm selected files.
- No unnecessary AI/agent language is present.
- Mobile layout is usable without relying on the preview being visible.
- Text does not overlap or overflow.
- Empty, loading, success, disabled, and error states are handled.
- Backend and frontend builds pass when both are affected.
