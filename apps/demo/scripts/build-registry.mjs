import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../src/components/ppt-agent/', import.meta.url);
const output = new URL('../public/r/', import.meta.url);
const items = [
  {
    name: 'ppt-ui',
    title: 'Presentation UI primitives',
    description: 'Shared shadcn/ui imports and editor button styles.',
    registryDependencies: ['badge', 'button', 'dialog', 'dropdown-menu', 'input', 'label', 'select', 'separator', 'textarea'],
    files: ['Controls.tsx', 'ui.ts'],
  },
  {
    name: 'ppt-chat',
    title: 'Design chat',
    description: 'Prompt composer with generation progress and review feedback.',
    registryDependencies: ['@ppt-agent/ppt-ui'],
    files: ['DeckChat.tsx', 'DesignProcess.tsx'],
  },
  {
    name: 'ppt-canvas',
    title: 'Slide canvas',
    description: 'Live Draw preview, replay, zoom and slide navigation.',
    registryDependencies: ['@ppt-agent/ppt-ui'],
    files: ['DeckCanvas.tsx'],
  },
  {
    name: 'ppt-slides',
    title: 'Slide list',
    description: 'Slide thumbnails, selection, and ordering.',
    registryDependencies: ['@ppt-agent/ppt-ui'],
    files: ['DeckSlides.tsx'],
  },
  {
    name: 'ppt-editor',
    title: 'Presentation editor',
    description: 'Compose chat, Live Draw and slide editing into a complete editor.',
    registryDependencies: ['@ppt-agent/ppt-chat', '@ppt-agent/ppt-canvas', '@ppt-agent/ppt-slides'],
    files: ['PptEditor.tsx', 'Dialogs.tsx', 'MapSlideEditor.tsx', 'Toolbar.tsx'],
  },
];

await mkdir(output, { recursive: true });
for (const item of items) {
  const files = await Promise.all(item.files.map(async file => {
    const path = 'components/ppt-agent/' + file;
    return {
      path, target: '@components/ppt-agent/' + file, type: 'registry:component',
      content: await readFile(new URL(file, source), 'utf8'),
    };
  }));
  await writeFile(new URL(item.name + '.json', output), JSON.stringify({
    $schema: 'https://ui.shadcn.com/schema/registry-item.json',
    ...item, type: 'registry:component', files,
    dependencies: item.name === 'ppt-ui' ? ['lucide-react', 'class-variance-authority'] : ['lucide-react'],
  }, null, 2) + '\n');
}
