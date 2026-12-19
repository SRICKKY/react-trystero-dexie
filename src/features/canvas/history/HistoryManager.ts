export type HistoryCommand = {
  label: string;
  coalesceKey?: string;
  undo: () => void;
  redo: () => void;
};

export class HistoryManager {
  private undoStack: HistoryCommand[] = [];
  private redoStack: HistoryCommand[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 100) {
    this.maxSize = maxSize;
  }

  push(command: HistoryCommand): void {
    const last = this.undoStack[this.undoStack.length - 1];
    if (
      command.coalesceKey &&
      last?.coalesceKey &&
      last.coalesceKey === command.coalesceKey
    ) {
      last.redo = command.redo;
      this.redoStack = [];
      return;
    }

    this.undoStack.push(command);
    if (this.undoStack.length > this.maxSize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo(): boolean {
    const command = this.undoStack.pop();
    if (!command) return false;
    command.undo();
    this.redoStack.push(command);
    return true;
  }

  redo(): boolean {
    const command = this.redoStack.pop();
    if (!command) return false;
    command.redo();
    this.undoStack.push(command);
    return true;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
