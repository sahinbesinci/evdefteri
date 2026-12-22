import type { Task } from "./tasks";

export type ActivityEvent = { title: string; body: string; tag: string };

// Derives the notifications this user should see from two consecutive task snapshots.
export function detectActivity(previous: Task[], next: Task[], me: string, nameOf: (email: string | null) => string): ActivityEvent[] {
  const before = new Map(previous.map((task) => [task.id, task]));
  const events: ActivityEvent[] = [];

  for (const task of next) {
    const old = before.get(task.id);
    const tag = `task-${task.id}`;

    if (!old) {
      if (task.assignee === me && task.createdBy && task.createdBy !== me) {
        events.push({ title: `${nameOf(task.createdBy)} sana bir görev atadı`, body: task.title, tag });
      }
      continue;
    }

    if (old.assignee !== me && task.assignee === me && task.createdBy !== me) {
      events.push({ title: "Sana bir görev atandı", body: task.title, tag });
    }
    if (task.createdBy === me && task.assignee !== me) {
      if (old.approval === "pending" && task.approval === "accepted") {
        events.push({ title: `${nameOf(task.assignee)} görevi kabul etti ✓`, body: task.title, tag });
      }
      if (old.approval === "pending" && task.approval === "declined") {
        events.push({ title: `${nameOf(task.assignee)} görevi reddetti`, body: task.title, tag });
      }
      if (!old.done && task.done) {
        events.push({ title: `${nameOf(task.assignee)} bir görevi tamamladı ✓`, body: task.title, tag });
      }
    }
  }
  return events;
}
