/** Runs a task once all tasks given before it have ended, whether they succeeded or failed. */
export type RunInTurn = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * Runs tasks one after the other, e.g. read-modify-write of the same file, so that no task sees
 * or overwrites a half-done change of another.
 */
export function oneAfterTheOther(): RunInTurn {
  let previous: Promise<unknown> = Promise.resolve();
  return (task) => {
    const result = previous.then(task);
    previous = result.catch(() => undefined);
    return result;
  };
}
