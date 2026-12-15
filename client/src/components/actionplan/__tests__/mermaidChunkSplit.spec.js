import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('mermaid / deep-dive chunk split', () => {
  const diagram = readFileSync(new URL('../BlueprintDiagram.vue', import.meta.url), 'utf8');
  const stepPanel = readFileSync(new URL('../StepPanel.vue', import.meta.url), 'utf8');
  const blueprintPage = readFileSync(
    new URL('../../../pages/PlanBlueprintPage.vue', import.meta.url),
    'utf8',
  );
  const viteConfig = readFileSync(new URL('../../../../../vite.config.js', import.meta.url), 'utf8');

  it('loads mermaid only when a diagram renders', () => {
    expect(diagram).not.toMatch(/import\s+mermaid\s+from\s+['"]mermaid['"]/);
    expect(diagram).toMatch(/import\(['"]mermaid['"]\)/);
  });

  it('lazy-loads StepDeepDivePanel behind the in-depth toggle', () => {
    expect(stepPanel).toMatch(/defineAsyncComponent\s*\(\s*\(\s*\)\s*=>\s*import\(['"].*StepDeepDivePanel/);
    expect(stepPanel).not.toMatch(/import\s+StepDeepDivePanel\s+from/);
    expect(blueprintPage).toMatch(/defineAsyncComponent\s*\(\s*\(\s*\)\s*=>\s*import\(['"].*StepDeepDivePanel/);
    expect(blueprintPage).not.toMatch(/import\s+StepDeepDivePanel\s+from/);
  });

  it('lazy-loads BlueprintDiagram on the blueprint page', () => {
    expect(blueprintPage).toMatch(/defineAsyncComponent\s*\(\s*\(\s*\)\s*=>\s*import\(['"].*BlueprintDiagram/);
    expect(blueprintPage).not.toMatch(/import\s+BlueprintDiagram\s+from/);
  });

  it('raises the chunk warning limit so Mermaid ELK does not fail the build log', () => {
    expect(viteConfig).toMatch(/chunkSizeWarningLimit:\s*1600/);
  });
});
