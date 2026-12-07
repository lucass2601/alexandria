import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentOf, machine, startOn, temporaryFolder } from './test-support';

async function writeSettings(appDataPath: string, content: string): Promise<void> {
  await writeFile(join(appDataPath, 'settings.json'), content);
}

describe('collapsed side panels', () => {
  it('are none on a fresh machine', async () => {
    const library = await machine();

    expect(await library.readCollapsedSidePanels()).toEqual([]);
  });

  it('are remembered after a restart', async () => {
    const appDataPath = await temporaryFolder();
    await startOn(appDataPath).saveCollapsedSidePanels(['rail', 'noteTree']);

    expect(await startOn(appDataPath).readCollapsedSidePanels()).toEqual(['rail', 'noteTree']);
  });

  it('are none again once the reader expanded both', async () => {
    const appDataPath = await temporaryFolder();
    const library = startOn(appDataPath);
    await library.saveCollapsedSidePanels(['noteTree']);

    await library.saveCollapsedSidePanels([]);

    expect(await startOn(appDataPath).readCollapsedSidePanels()).toEqual([]);
  });

  it('are those saved last when the reader toggles quickly, next to the other settings', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = await temporaryFolder();
    const library = startOn(appDataPath);

    await Promise.all([
      library.createNewLibrary(libraryPath),
      library.saveCollapsedSidePanels(['rail']),
      library.saveWorkspaceWidth(520),
      library.saveCollapsedSidePanels(['rail', 'noteTree']),
      library.saveCollapsedSidePanels(['noteTree']),
    ]);

    const restarted = startOn(appDataPath);
    expect(await restarted.readCollapsedSidePanels()).toEqual(['noteTree']);
    expect(await restarted.readWorkspaceWidth()).toBe(520);
    expect(await restarted.openSavedLibrary()).toEqual({ status: 'opened', libraryPath });
  });

  it('are remembered per machine, not in the library shared with another machine', async () => {
    const libraryPath = await temporaryFolder();
    const firstMachine = await machine();
    await firstMachine.createNewLibrary(libraryPath);
    const libraryBefore = await contentOf(libraryPath);

    await firstMachine.saveCollapsedSidePanels(['rail']);

    expect(await contentOf(libraryPath)).toEqual(libraryBefore);
    const secondMachine = await machine();
    await secondMachine.openExistingLibrary(libraryPath);
    expect(await secondMachine.readCollapsedSidePanels()).toEqual([]);
  });

  it.each([
    ['settings that are no JSON', '{ kaputt'],
    ['settings that are no object', '["rail"]'],
    ['collapsed side panels that are no list', JSON.stringify({ collapsedSidePanels: 'rail' })],
    ['collapsed side panels that are an object', JSON.stringify({ collapsedSidePanels: {} })],
  ])('count as not set in %s', async (_case, content) => {
    const appDataPath = await temporaryFolder();
    await writeSettings(appDataPath, content);

    expect(await startOn(appDataPath).readCollapsedSidePanels()).toEqual([]);
  });

  it('keep the side panels Alexandria knows of a list that also holds something else', async () => {
    const appDataPath = await temporaryFolder();
    await writeSettings(
      appDataPath,
      JSON.stringify({ collapsedSidePanels: ['noteTree', 'chat', 7, null, 'noteTree', 'rail'] }),
    );

    expect(await startOn(appDataPath).readCollapsedSidePanels()).toEqual(['noteTree', 'rail']);
  });
});
