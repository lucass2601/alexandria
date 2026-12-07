import { describe, expect, it } from 'vitest';
import { contentOf, machine, startOn, temporaryFolder } from './test-support';

describe('workspace width', () => {
  it('is not known on a fresh machine', async () => {
    const library = await machine();

    expect(await library.readWorkspaceWidth()).toBeUndefined();
  });

  it('is remembered after a restart', async () => {
    const appDataPath = await temporaryFolder();
    await startOn(appDataPath).saveWorkspaceWidth(520);

    expect(await startOn(appDataPath).readWorkspaceWidth()).toBe(520);
  });

  it('is the width saved last when the reader drags the divider several times', async () => {
    const appDataPath = await temporaryFolder();
    const library = startOn(appDataPath);

    await Promise.all([480, 610, 390].map((width) => library.saveWorkspaceWidth(width)));

    expect(await library.readWorkspaceWidth()).toBe(390);
    expect(await startOn(appDataPath).readWorkspaceWidth()).toBe(390);
  });

  it('is remembered per machine, not in the library shared with another machine', async () => {
    const libraryPath = await temporaryFolder();
    const firstMachine = await machine();
    await firstMachine.createNewLibrary(libraryPath);
    const libraryBefore = await contentOf(libraryPath);

    await firstMachine.saveWorkspaceWidth(520);

    expect(await contentOf(libraryPath)).toEqual(libraryBefore);
    const secondMachine = await machine();
    await secondMachine.openExistingLibrary(libraryPath);
    expect(await secondMachine.readWorkspaceWidth()).toBeUndefined();
  });

  it('is kept when the reader opens another library', async () => {
    const appDataPath = await temporaryFolder();
    const library = startOn(appDataPath);
    await library.createNewLibrary(await temporaryFolder());
    await library.saveWorkspaceWidth(520);

    await library.createNewLibrary(await temporaryFolder());

    expect(await startOn(appDataPath).readWorkspaceWidth()).toBe(520);
  });

  it('does not make the machine forget its library, even when both are saved at once', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = await temporaryFolder();
    const library = startOn(appDataPath);

    await Promise.all([library.createNewLibrary(libraryPath), library.saveWorkspaceWidth(520)]);

    const restarted = startOn(appDataPath);
    expect(await restarted.openSavedLibrary()).toEqual({ status: 'opened', libraryPath });
    expect(await restarted.readWorkspaceWidth()).toBe(520);
  });
});
