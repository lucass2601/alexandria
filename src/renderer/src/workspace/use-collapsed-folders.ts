import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotePath } from '../../../shared/api';
import { folderOf, isInEntry, movedPath } from '../../../shared/note-tree-names';
import { foldersOnTheWayTo } from './note-names';

/** The folders of the note tree the reader collapsed, and what changes them. */
export interface CollapsedFolders {
  collapsed: ReadonlySet<NotePath>;
  /**
   * Whether the collapsed folders this machine remembers for the book are known yet. Until then
   * the tree would show folders open that the reader collapsed.
   */
  loaded: boolean;
  /** Collapses an open folder, opens a collapsed one. */
  toggle: (folder: NotePath) => void;
  /** Opens a folder and all folders it lies in, so that it shows. */
  reveal: (folder: NotePath) => void;
  /**
   * An entry of the tree was renamed or moved from `from` to `to`: collapsed folders in it stay
   * collapsed at their new place. The open note following it does not open its folder.
   */
  moved: (from: NotePath, to: NotePath) => void;
  /** An entry of the tree went to the trash: folders in it are forgotten. */
  removed: (entry: NotePath) => void;
}

/**
 * The folders of a book's note tree the reader collapsed, remembered on this machine. The folder
 * of the open note opens whenever another note opens, also when it opens with the book, but not
 * when the open note is renamed or moved.
 */
export function useCollapsedFolders(
  bookId: string,
  openNote: NotePath | undefined,
  onFailure: (error: unknown) => void,
): CollapsedFolders {
  const [collapsed, setCollapsed] = useState<ReadonlySet<NotePath>>(new Set());
  const [loaded, setLoaded] = useState(false);
  // The set as last changed, for changes made right after one another before React renders again.
  const current = useRef<ReadonlySet<NotePath>>(collapsed);
  // Changes before loading would overwrite what this machine remembers.
  const loadedNow = useRef(false);
  const openNoteNow = useRef(openNote);

  const change = useCallback(
    (changed: ReadonlySet<NotePath>) => {
      current.current = changed;
      setCollapsed(changed);
      window.alexandria.saveCollapsedNoteFolders(bookId, [...changed]).catch(onFailure);
    },
    [bookId, onFailure],
  );

  const reveal = useCallback(
    (folder: NotePath) => {
      if (!loadedNow.current) return;
      const hidden = foldersOnTheWayTo(folder).filter((onTheWay) => current.current.has(onTheWay));
      if (hidden.length === 0) return;
      const changed = new Set(current.current);
      for (const onTheWay of hidden) changed.delete(onTheWay);
      change(changed);
    },
    [change],
  );

  const toggle = useCallback(
    (folder: NotePath) => {
      if (!loadedNow.current) return;
      const changed = new Set(current.current);
      if (!changed.delete(folder)) changed.add(folder);
      change(changed);
    },
    [change],
  );

  const moved = useCallback(
    (from: NotePath, to: NotePath) => {
      if (openNoteNow.current !== undefined) {
        openNoteNow.current = movedPath(openNoteNow.current, from, to);
      }
      if (!loadedNow.current) return;
      const changed = new Set([...current.current].map((folder) => movedPath(folder, from, to)));
      if ([...changed].every((folder) => current.current.has(folder))) return;
      change(changed);
    },
    [change],
  );

  const removed = useCallback(
    (entry: NotePath) => {
      if (!loadedNow.current) return;
      const changed = new Set([...current.current].filter((folder) => !isInEntry(folder, entry)));
      // A folder of the same name created later opens like any new one.
      if (changed.size !== current.current.size) change(changed);
    },
    [change],
  );

  useEffect(() => {
    let stillShown = true;
    function show(folders: ReadonlySet<NotePath>) {
      current.current = folders;
      loadedNow.current = true;
      setCollapsed(folders);
      setLoaded(true);
      if (openNoteNow.current !== undefined) reveal(folderOf(openNoteNow.current));
    }
    window.alexandria.readCollapsedNoteFolders(bookId).then(
      (folders) => {
        if (stillShown) show(new Set(folders));
      },
      (error: unknown) => {
        if (!stillShown) return;
        // The tree shows all folders open rather than none at all.
        show(new Set());
        onFailure(error);
      },
    );
    return () => {
      stillShown = false;
      loadedNow.current = false;
    };
  }, [bookId, reveal, onFailure]);

  useEffect(() => {
    // Known already: the open note followed its renamed or moved folder (see `moved`).
    if (openNote === openNoteNow.current) return;
    openNoteNow.current = openNote;
    if (openNote !== undefined) reveal(folderOf(openNote));
  }, [openNote, reveal]);

  return { collapsed, loaded, toggle, reveal, moved, removed };
}
