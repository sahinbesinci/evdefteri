import { findMember, firstName, MemberAvatar, possessive, type Member } from "./members";

export type Approval = "pending" | "accepted" | "declined";

export type Task = {
  id: string;
  title: string;
  due: string;
  assignee: string;
  createdBy: string | null;
  approval: Approval;
  done: boolean;
};

export type TaskActions = {
  onToggle: (task: Task) => void;
  onDecide: (task: Task, decision: "accepted" | "declined") => void;
  onTakeOver: (task: Task) => void;
};

function personName(members: Member[], email: string | null, currentEmail: string): string {
  if (email === currentEmail) return "Sen";
  return firstName(findMember(members, email).member);
}

export function TaskRow({ task, members, currentEmail, actions }: {
  task: Task;
  members: Member[];
  currentEmail: string;
  actions: TaskActions;
}) {
  const { member: assignee, index } = findMember(members, task.assignee);
  const assigneeName = personName(members, task.assignee, currentEmail);
  const creatorName = task.createdBy && task.createdBy !== task.assignee ? personName(members, task.createdBy, currentEmail) : null;
  const canComplete = task.approval === "accepted";
  const isMyDecision = task.approval === "pending" && task.assignee === currentEmail;
  const statusClass = task.approval === "accepted" ? "" : `is-${task.approval}`;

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
        <strong>{task.title}</strong>
        <span>
          {task.due} · Sorumlu: <b>{assigneeName}</b>
          {creatorName && <> · Ekleyen: {creatorName}</>}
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
    <div className="assignee-picker" role="radiogroup" aria-label="Görev kime ait?">
      <span>Kime:</span>
      {members.map((member, index) => (
        <button
          type="button"
          key={member.email}
          role="radio"
          aria-checked={value === member.email}
          className={value === member.email ? "selected" : ""}
          onClick={() => onChange(member.email)}
        >
          <MemberAvatar member={member} index={index} />
          {member.email === currentEmail ? "Ben" : firstName(member)}
        </button>
      ))}
    </div>
  );
}
