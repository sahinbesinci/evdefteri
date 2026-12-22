import { addDays, dueGroup, formatDue, relativeTime } from "./dates";
import { findMember, firstName, MemberAvatar, possessive, type Member } from "./members";

export type Approval = "pending" | "accepted" | "declined";

export type Task = {
  id: string;
  title: string;
  notes: string | null;
  dueDate: string | null;
  assignee: string;
  createdBy: string | null;
  approval: Approval;
  done: boolean;
  createdAt: string;
  completedAt: string | null;
};

export type TaskActions = {
  onToggle: (task: Task) => void;
  onDecide: (task: Task, decision: "accepted" | "declined") => void;
  onTakeOver: (task: Task) => void;
  onEdit: (task: Task) => void;
};

export function personName(members: Member[], email: string | null, currentEmail: string): string {
  if (email === currentEmail) return "Sen";
  return firstName(findMember(members, email).member);
}

export function canModifyTask(task: Task, currentEmail: string): boolean {
  return !task.createdBy || task.createdBy === currentEmail || task.assignee === currentEmail;
}

export function TaskRow({ task, members, currentEmail, today, now, actions }: {
  task: Task;
  members: Member[];
  currentEmail: string;
  today: string;
  now: Date;
  actions: TaskActions;
}) {
  const { member: assignee, index } = findMember(members, task.assignee);
  const assigneeName = personName(members, task.assignee, currentEmail);
  const creatorName = task.createdBy && task.createdBy !== task.assignee ? personName(members, task.createdBy, currentEmail) : null;
  const canComplete = task.approval === "accepted";
  const isMyDecision = task.approval === "pending" && task.assignee === currentEmail;
  const statusClass = task.approval === "accepted" ? "" : `is-${task.approval}`;
  const group = task.done ? "done" : dueGroup(task.dueDate, today);

  return (
    <div className={`task-row ${task.done ? "is-done" : ""} ${statusClass}`}>
      <button
        className={`check-button ${task.done ? "checked" : ""}`}
        onClick={() => actions.onToggle(task)}
        disabled={!canComplete}
        title={canComplete ? undefined : "Görev önce kabul edilmeli"}
        aria-label={task.done ? "Görevi tamamlanmadı olarak işaretle" : "Görevi tamamlandı olarak işaretle"}
      >
        {task.done && <span>✓</span>}
      </button>
      <div className="task-copy">
        <button className="task-title" onClick={() => actions.onEdit(task)} title="Ayrıntılar ve düzenleme">
          {task.title}
          {task.notes && <span className="task-note-mark" aria-label="Notu var"> ✎</span>}
        </button>
        <span className="task-meta">
          {task.done
            ? <span className="due-chip due-done">✓ {relativeTime(task.completedAt, now) || "Tamamlandı"}</span>
            : <span className={`due-chip due-${group}`}>{formatDue(task.dueDate, today)}</span>}
          <span>Sorumlu: <b>{assigneeName}</b></span>
          {creatorName && <span>Ekleyen: {creatorName}</span>}
          <span className="task-age">{relativeTime(task.createdAt, now)} eklendi</span>
        </span>
        {task.approval === "pending" && !isMyDecision && <em className="task-badge badge-pending">{possessive(assigneeName)} onayı bekleniyor</em>}
        {task.approval === "declined" && <em className="task-badge badge-declined">{assigneeName} reddetti</em>}
      </div>
      {isMyDecision && (
        <div className="task-decision">
          <button className="decision-accept" onClick={() => actions.onDecide(task, "accepted")}>Kabul et</button>
          <button className="decision-decline" onClick={() => actions.onDecide(task, "declined")}>Reddet</button>
        </div>
      )}
      {task.approval === "declined" && task.createdBy === currentEmail && (
        <div className="task-decision">
          <button className="decision-accept" onClick={() => actions.onTakeOver(task)}>Kendime al</button>
        </div>
      )}
      <MemberAvatar member={assignee} index={index} className="task-avatar" />
    </div>
  );
}

export function AssigneePicker({ members, currentEmail, value, onChange }: {
  members: Member[];
  currentEmail: string;
  value: string;
  onChange: (email: string) => void;
}) {
  if (members.length < 2) return null;
  return (
    <div className="picker-row" role="radiogroup" aria-label="Görev kime ait?">
      <span>Kime:</span>
      {members.map((member, index) => (
        <button
          type="button"
          key={member.email}
          role="radio"
          aria-checked={value === member.email}
          className={`picker-chip ${value === member.email ? "selected" : ""}`}
          onClick={() => onChange(member.email)}
        >
          <MemberAvatar member={member} index={index} />
          {member.email === currentEmail ? "Ben" : firstName(member)}
        </button>
      ))}
    </div>
  );
}

export function DuePicker({ value, today, onChange }: {
  value: string | null;
  today: string;
  onChange: (dueDate: string | null) => void;
}) {
  const tomorrow = addDays(today, 1);
  const options: { label: string; value: string | null }[] = [
    { label: "Bugün", value: today },
    { label: "Yarın", value: tomorrow },
    { label: "Tarihsiz", value: null },
  ];
  const custom = value !== null && value !== today && value !== tomorrow;
  return (
    <div className="picker-row" role="group" aria-label="Son tarih">
      <span>Ne zaman:</span>
      {options.map((option) => (
        <button
          type="button"
          key={option.label}
          aria-pressed={value === option.value}
          className={`picker-chip text-chip ${value === option.value ? "selected" : ""}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
      <label className={`picker-chip date-chip ${custom ? "selected" : ""}`}>
        <span aria-hidden="true">📅</span>
        <input type="date" aria-label="Tarih seç" value={value ?? ""} onChange={(event) => onChange(event.target.value || null)} />
      </label>
    </div>
  );
}
