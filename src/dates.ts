export type DueGroup = "overdue" | "today" | "tomorrow" | "week" | "later" | "none";

export const dueGroupOrder: DueGroup[] = ["overdue", "today", "tomorrow", "week", "later", "none"];

export const dueGroupLabels: Record<DueGroup, string> = {
  overdue: "Gecikmiş",
  today: "Bugün",
  tomorrow: "Yarın",
  week: "Bu hafta",
  later: "Daha sonra",
  none: "Tarihsiz",
};

export function localISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localISODate(date);
}

export function dueGroup(dueDate: string | null, today: string): DueGroup {
  if (!dueDate) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  if (dueDate === addDays(today, 1)) return "tomorrow";
  if (dueDate <= addDays(today, 7)) return "week";
  return "later";
}

export function formatDue(dueDate: string | null, today: string): string {
  if (!dueDate) return "Tarihsiz";
  if (dueDate === today) return "Bugün";
  if (dueDate === addDays(today, 1)) return "Yarın";
  if (dueDate === addDays(today, -1)) return "Dün";
  const date = new Date(`${dueDate}T12:00:00`);
  const sameYear = dueDate.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

export function relativeTime(iso: string | null, now: Date): string {
  if (!iso) return "";
  const then = new Date(iso);
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (seconds < 60) return "az önce";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.round((new Date(localISODate(now)).getTime() - new Date(localISODate(then)).getTime()) / 86_400_000);
  if (days <= 1) return "dün";
  if (days < 7) return `${days} gün önce`;
  const sameYear = then.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(then);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
