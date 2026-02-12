import type { BeatCommand } from './types';

interface ScheduledCommand {
  dueAtSec: number;
  command: BeatCommand;
}

export class BeatCommandRunner {
  private pending: ScheduledCommand[] = [];

  constructor(
    private readonly nowSec: () => number,
    private readonly executeNow: (command: BeatCommand) => void
  ) {}

  enqueue(commands: BeatCommand[] | undefined): void {
    if (!commands || commands.length === 0) {
      return;
    }

    const now = this.nowSec();
    for (const command of commands) {
      if (command.delayMs && command.delayMs > 0) {
        this.pending.push({
          dueAtSec: now + command.delayMs / 1000,
          command
        });
        continue;
      }
      this.executeNow(command);
    }
  }

  update(): void {
    if (this.pending.length === 0) {
      return;
    }

    const now = this.nowSec();
    this.pending.sort((a, b) => a.dueAtSec - b.dueAtSec);

    let executeUntil = 0;
    while (executeUntil < this.pending.length && this.pending[executeUntil].dueAtSec <= now) {
      executeUntil += 1;
    }

    if (executeUntil === 0) {
      return;
    }

    const due = this.pending.splice(0, executeUntil);
    for (const item of due) {
      this.executeNow(item.command);
    }
  }

  clear(): void {
    this.pending = [];
  }
}
