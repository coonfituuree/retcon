# Retcon web design

## Foundations

Use [tokens.css](src/shared/styles/tokens.css) for shared values. Manrope ships locally with Cyrillic glyphs. Body text starts at 16px. Reserve `--display` for the main landing headline and `--heading` for section titles. Use smaller headings in forms and the workspace.

- Use `--ink` for primary text, `--muted` for supporting copy and `--danger` for errors. Always explain errors in words.
- Use `--green` for the primary action and `--mint` for selection. Panels sit on white or `--wash`.
- Space controls on a 4px scale. Use `--space-2` between labels and fields, `--space-6` between groups and `--space-section` on public pages. Controls have a 12px radius and large panels use 24px.

## Components

Import `Brand`, `CrateIllustration`, `ActionLink`, form fields and `Submit` from `@/shared/ui`. Use links for navigation and buttons for actions. Keep one primary action per group. Use the secondary link for alternatives and the light variant on a dark surface.

Keep keyboard focus visible. Label icon buttons, mark decorative graphics as hidden and disable submission while saving. Place validation feedback beside the field. Explain the next step after a company applies.

## Screen layout

Keep section-specific styles in a CSS module beside the widget. The landing page uses a 1280px content limit, a single column below 821px and stacked actions on small phones. Check Russian labels at phone and desktop widths. Reuse an existing component or add a shared variant when a second screen needs the same behavior.
