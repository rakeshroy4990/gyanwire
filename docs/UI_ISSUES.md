# UI Issues & Follow-Ups

## Open

### 1. 7-Day Execution Flow is half cut and not scrollable
- **Reported:** 2026-12-12
- **Where:** Blueprint page (`/plans/:id/blueprint`) → **Visual Architecture & Funnel** → **7-Day Execution Flow** tab
- **Related files:**
  - `client/src/pages/PlanBlueprintPage.vue` (`archDiagram`, `flowchart LR`)
  - `client/src/components/actionplan/BlueprintDiagram.vue` (`.blueprint-diagram`, `.blueprint-diagram__svg`)
  - `client/src/styles/flow.css`
- **Issue:** The horizontal 7-Day Execution Flow diagram (`flowchart LR`) gets cut off mid-diagram and cannot be scrolled horizontally.
- **Status:** Open
