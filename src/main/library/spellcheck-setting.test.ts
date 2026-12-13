import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentOf, machine, startOn, temporaryFolder } from './test-support';

async function writeSettings(appDataPath: string, content: string): Promise<void> {
  await writeFile(join(appDataPath, 'settings.json'), content);
}

describe('spellcheck', () => {
  it('is on on a fresh machine', async () => {
    const library = await machine();

    expect(await library.readSpellcheck()).toBe(true);
  });

  it('stays off after a restart once the reader turned it off', async () => {
    const appDataPath = await temporaryFolder();
    await startOn(appDataPath).saveSpellcheck(false);

    expect(await startOn(appDataPath).readSpellcheck()).toBe(false);
  });

  it('is on again after a restart once the reader turned it back on', async () => {
    const appDataPath = await temporaryFolder();
    const library = startOn(appDataPath);
    await library.saveSpellcheck(false);

    await library.saveSpellcheck(true);

    expect(await startOn(appDataPath).readSpellcheck()).toBe(true);
  });

  it('is the state saved last when the reader toggles quickly, next to the other settings', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = await temporaryFolder();
    const library = startOn(appDataPath);

    await Promise.all([
      library.createNewLibrary(libraryPath),
      library.saveSpellcheck(false),
      library.saveWorkspaceWidth(520),
      library.saveSpellcheck(true),
      library.saveCollapsedSidePanels(['rail']),
      library.saveSpellcheck(false),
    ]);

    const restarted = startOn(appDataPath);
    expect(await restarted.readSpellcheck()).toBe(false);
    expect(await restarted.readWorkspaceWidth()).toBe(520);
    expect(await restarted.readCollapsedSidePanels()).toEqual(['rail']);
    expect(await restarted.openSavedLibrary()).toEqual({ status: 'opened', libraryPath });
  });

  it('is remembered per machine, not in the library shared with another machine', async () => {
    const libraryPath = await temporaryFolder();
    const firstMachine = await machine();
    await firstMachine.createNewLibrary(libraryPath);
    const libraryBefore = await contentOf(libraryPath);

    await firstMachine.saveSpellcheck(false);

    expect(await contentOf(libraryPath)).toEqual(libraryBefore);
    const secondMachine = await machine();
    await secondMachine.openExistingLibrary(libraryPath);
    expect(await secondMachine.readSpellcheck()).toBe(true);
  });

  it.each([
    ['settings that are no JSON', '{ kaputt'],
    ['settings that are no object', '[false]'],
    ['a spellcheck that is no yes or no', JSON.stringify({ spellcheck: 'aus' })],
    ['a spellcheck that is nothing', JSON.stringify({ spellcheck: null })],
  ])('is on in %s', async (_case, content) => {
    const appDataPath = await temporaryFolder();
    await writeSettings(appDataPath, content);

    expect(await startOn(appDataPath).readSpellcheck()).toBe(true);
  });
});
