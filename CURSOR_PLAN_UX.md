# Gyanwire UX sequence (U0–U8)

Active sequence after S0–S16 in [`CURSOR_PLAN_FLOW_FIRST.md`](CURSOR_PLAN_FLOW_FIRST.md) and N1–N7 in [`CURSOR_PLAN_NEWS_TO_ACTION_PLAN.md`](CURSOR_PLAN_NEWS_TO_ACTION_PLAN.md). Keep each change scoped to one U step.

Goal: every screen says the same thing. Today's news becomes a business you can start, and a plan you can follow.

## Stack added in U0

- `motion-v` (MIT): layout morphs, in-view reveals, springs.
- `reka-ui` (MIT): Dialog, Popover, Accordion, DropdownMenu, ToggleGroup, Tooltip. Drawers are built on Dialog.
- `@vueuse/core` (MIT): clipboard, keys, reduced motion.
- `@lucide/vue` (ISC): icons in place of text labels.
- `vue-sonner` (MIT): toasts with Undo.
- `@axe-core/playwright` (dev): accessibility checks.
- Keep vendored scrollcraft for the pinned landing act. No Lenis, no GSAP, no chart library.

Shared primitives live in `client/src/components/ui/` (`AppDialog`, `AppDrawer`, `AppToast`, `MetaLine`, `EmptyState`) and `client/src/styles/ui.css`. Flow styles live in `client/src/styles/flow.css`.

## Steps

- [ ] U0 Foundations: packages, `--d-fast/--d-base/--d-slow` tokens, UI wrappers, dead idea components removed.
- [ ] U1 Landing: `/` is the motion landing for signed-out visitors, `/news` is the feed. `GET /api/public/showcase` serves cached story, idea and plan steps with no model call.
- [ ] U2 Feed: one `NewsCard` for feed, top strip and Must-know. Filters in one popover. Why-lines read as sentences.
- [ ] U3 Popups: dialogs for sign-in (shows the clicked story), auto sign-in after register, 3-question onboarding, limit dialog, undo toast instead of the timing modal.
- [ ] U4 Idea studio: one page for `/news/:id/ideas` and `/idea`. Story, Idea, Plan rail. Idea cards show who, price, effort, urgency and scores. Compare drawer. Launch chooser links content plan or `/plan`.
- [ ] U5 Plan board: `/action-plan/:id` shows a timeline and the selected step side by side. `GET /api/action-plans/{id}/steps` returns every step detail at once.
- [ ] U6 Step detail: mission card, visible work-kit checklist with copy buttons, one tool row with tier badges, one help accordion, previous/next and j/k.
- [ ] U7 Coming back: `/ideas` hub of saved ideas and plans in progress, continue card on the feed, new-since-last-visit badge, idea quota counted once.
- [ ] U8 Verify: Vitest, Spring context tests, Playwright flow at 1440/1024/390 with reduced motion and axe, separate-model review.

## Rules that still apply

- Page shells use `width: var(--page)`.
- Components call composables, composables call services.
- New endpoints get validation, a Spring test, and a context smoke test.
- Reduced motion gets a static layout, not a slower animation.
