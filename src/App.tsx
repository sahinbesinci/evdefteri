import { useEffect, useRef, useState, type FormEvent } from "react";
import { dueGroup, dueGroupLabels, dueGroupOrder, localISODate } from "./dates";
import HouseLogo from "./HouseLogo";
import LoginScreen, { type User } from "./LoginScreen";
import { showLocalNotification } from "./localNotify";
import NotificationCenter, { type Inbox } from "./NotificationCenter";
import { findMember, firstName, MemberAvatar, MemberStack, possessive, type Member } from "./members";
import ThemePicker from "./ThemePicker";
import TaskEditor, { type TaskChanges } from "./TaskEditor";
import { AssigneePicker, DuePicker, TaskRow, type Task, type TaskActions } from "./tasks";

type ShoppingItem = {
  id: string;
  name: string;
  done: boolean;
};

type Page = "overview" | "tasks" | "shopping" | "upcoming";

const navItems: { page: Page; label: string; icon: string }[] = [
  { page: "overview", label: "Genel Bakış", icon: "⌂" },
  { page: "tasks", label: "Görevler", icon: "✓" },
  { page: "shopping", label: "Alışveriş Listesi", icon: "▤" },
  { page: "upcoming", label: "Yemek Planı", icon: "♧" },
  { page: "upcoming", label: "Bütçe & Faturalar", icon: "◉" },
  { page: "upcoming", label: "Notlar", icon: "▧" },
];

const UNAUTHORIZED_EVENT = "evdefteri:unauthorized";

class UnexpectedResponseError extends Error {}
const REFRESH_EVENT = "evdefteri:refresh";

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    window.dispatchEvent(new Event(REFRESH_EVENT));
    throw new UnexpectedResponseError("Sunucudan beklenmeyen bir yanıt geldi (ağ veya proxy kaynaklı olabilir). Liste yenilendi; işlemin sonucunu kontrol edin.");
  }

  if (response.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error
      : "İstek tamamlanamadı.";
    throw new Error(message);
  }

  return body as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Beklenmeyen bir hata oluştu.";
}

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then(async (response) => {
        const body: unknown = await response.json();
        const loaded = response.ok && typeof body === "object" && body !== null && "user" in body ? body.user as User : null;
        if (active) setUser(loaded);
      })
      .catch(() => { if (active) setUser(null); });
    const onUnauthorized = () => setUser(null);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, []);

  async function logout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.google?.accounts.id.disableAutoSelect();
      setUser(null);
    }
  }

  if (user === undefined) return <div className="auth-loading" role="status">Yükleniyor...</div>;
  if (!user) return <LoginScreen onLogin={setUser} />;
  return <HomeApp user={user} onLogout={logout} />;
}

type StatusFilter = "open" | "waiting" | "done" | "all";

const statusFilters: { id: StatusFilter; label: string }[] = [
  { id: "open", label: "Yapılacak" },
  { id: "waiting", label: "Onay / Red" },
  { id: "done", label: "Tamamlanan" },
  { id: "all", label: "Tümü" },
];

function matchesStatus(task: Task, filter: StatusFilter): boolean {
  if (filter === "open") return !task.done && task.approval === "accepted";
  if (filter === "waiting") return !task.done && task.approval !== "accepted";
  if (filter === "done") return task.done;
  return true;
}

function sortByDue(tasks: Task[], today: string): Task[] {
  return [...tasks].sort((a, b) => {
    const groupDiff = dueGroupOrder.indexOf(dueGroup(a.dueDate, today)) - dueGroupOrder.indexOf(dueGroup(b.dueDate, today));
    if (groupDiff !== 0) return groupDiff;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function sortForStatus(tasks: Task[], filter: StatusFilter, today: string): Task[] {
  if (filter === "done") return [...tasks].sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  return sortByDue(tasks, today);
}

function groupTasks(tasks: Task[], today: string) {
  const open = sortByDue(tasks.filter((task) => !task.done), today);
  const groups = dueGroupOrder
    .map((key) => ({ key: key as string, label: dueGroupLabels[key], items: open.filter((task) => dueGroup(task.dueDate, today) === key) }))
    .filter((group) => group.items.length > 0);
  const done = tasks.filter((task) => task.done);
  if (done.length > 0) groups.push({ key: "done", label: "Tamamlanan", items: sortForStatus(done, "done", today) });
  return groups;
}

function HomeApp({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [page, setPage] = useState<Page>("overview");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [shopping, setShopping] = useState<ShoppingItem[]>([]);
  const [members, setMembers] = useState<Member[]>([{ email: user.email, name: user.name, picture: user.picture }]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState("");
  const [taskAssignee, setTaskAssignee] = useState(user.email);
  const [taskDue, setTaskDue] = useState<string | null>(() => localISODate(new Date()));
  const [taskFilter, setTaskFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("open");
  const [taskSearch, setTaskSearch] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [refreshKey, setRefreshKey] = useState(0);
  const [inbox, setInbox] = useState<Inbox>({ items: [], unread: 0 });
  const knownNotificationsRef = useRef<Set<string> | null>(null);
  const [shoppingDraft, setShoppingDraft] = useState("");
  const [toast, setToast] = useState("");

  const todayISO = localISODate(now);
  const pendingTasks = tasks.filter((task) => !task.done && task.approval !== "declined");
  const awaitingMe = tasks.filter((task) => task.approval === "pending" && task.assignee === user.email);
  const dueToday = pendingTasks.filter((task) => ["overdue", "today"].includes(dueGroup(task.dueDate, todayISO)));
  const overviewTasks = sortByDue(pendingTasks.filter((task) => !awaitingMe.includes(task)), todayISO).slice(0, 5);
  const searchText = taskSearch.trim().toLocaleLowerCase("tr-TR");
  const personTasks = tasks
    .filter((task) => taskFilter === "all" || task.assignee === taskFilter)
    .filter((task) => !searchText || `${task.title} ${task.notes ?? ""}`.toLocaleLowerCase("tr-TR").includes(searchText));
  const statusCounts: Record<StatusFilter, number> = {
    open: personTasks.filter((task) => matchesStatus(task, "open")).length,
    waiting: personTasks.filter((task) => matchesStatus(task, "waiting")).length,
    done: personTasks.filter((task) => matchesStatus(task, "done")).length,
    all: personTasks.length,
  };
  const filteredTasks = personTasks.filter((task) => matchesStatus(task, statusFilter));
  const editingTask = tasks.find((task) => task.id === editingTaskId) ?? null;
  const pendingShopping = shopping.filter((item) => !item.done);
  const today = new Intl.DateTimeFormat("tr-TR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  const heading = page === "overview" ? "Genel Bakış" : page === "tasks" ? "Görevler" : page === "shopping" ? "Alışveriş Listesi" : "Çok yakında";

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [loadedTasks, loadedShopping, loadedMembers, loadedInbox] = await Promise.all([
          apiRequest<Task[]>("/tasks"),
          apiRequest<ShoppingItem[]>("/shopping-items"),
          apiRequest<Member[]>("/members"),
          apiRequest<Inbox>("/notifications"),
        ]);
        if (active) {
          const known = knownNotificationsRef.current;
          if (known) {
            for (const item of loadedInbox.items) {
              if (item.read || known.has(item.id)) continue;
              setToast(`${item.title}: ${item.body}`);
              void showLocalNotification(item.title, item.body, item.taskId ? `task-${item.taskId}` : item.id);
            }
          }
          knownNotificationsRef.current = new Set(loadedInbox.items.map((item) => item.id));
          setInbox(loadedInbox);
          setTasks(loadedTasks);
          setShopping(loadedShopping);
          if (loadedMembers.length > 0) setMembers(loadedMembers);
          setApiError(null);
        }
      } catch (error) {
        if (active) setApiError(errorMessage(error));
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadData();
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    const refresh = () => setRefreshKey((current) => current + 1);
    let stopped = false;
    let timer = 0;
    let lastVersion: string | null = null;

    async function checkForChanges() {
      window.clearTimeout(timer);
      try {
        const response = await fetch("/api/version");
        if (response.ok) {
          const { version } = await response.json() as { version: string };
          if (lastVersion !== null && version !== lastVersion) refresh();
          lastVersion = version;
        }
      } catch {
        // Bir sonraki denemede tekrar kontrol edilir.
      }
      if (!stopped) timer = window.setTimeout(checkForChanges, document.visibilityState === "visible" ? 5_000 : 30_000);
    }

    void checkForChanges();
    const onVisible = () => { if (document.visibilityState === "visible") void checkForChanges(); };
    const onWorkerMessage = (event: MessageEvent) => { if (event.data?.type === "evdefteri:push") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(REFRESH_EVENT, refresh);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(REFRESH_EVENT, refresh);
      navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
    };
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), toast.includes(":") ? 7000 : 2400);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = taskDraft.trim();
    if (!title) return;
    try {
      const task = await apiRequest<Task>("/tasks", {
        method: "POST",
        body: JSON.stringify({ title, dueDate: taskDue, assignee: taskAssignee }),
      });
      setTasks((current) => [task, ...current]);
      setTaskDraft("");
      setApiError(null);
      setToast(task.approval === "pending" ? `Görev ${firstName(findMember(members, task.assignee).member)} onayına gönderildi` : "Görev eklendi");
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  async function addShoppingItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = shoppingDraft.trim();
    if (!name) return;
    try {
      const item = await apiRequest<ShoppingItem>("/shopping-items", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setShopping((current) => [...current, item]);
      setShoppingDraft("");
      setApiError(null);
      setToast("Listeye eklendi");
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  async function updateTask(task: Task, path: string, init: RequestInit, message?: string): Promise<boolean> {
    try {
      const updatedTask = await apiRequest<Task>(path, init);
      setTasks((current) => current.map((currentTask) => currentTask.id === task.id ? updatedTask : currentTask));
      setApiError(null);
      if (message) setToast(message);
      return true;
    } catch (error) {
      setApiError(errorMessage(error));
      setToast(errorMessage(error));
      return false;
    }
  }

  async function deleteTask(task: Task): Promise<boolean> {
    try {
      await apiRequest<{ ok: true }>(`/tasks/${task.id}/delete`, { method: "POST" });
      setTasks((current) => current.filter((currentTask) => currentTask.id !== task.id));
      setApiError(null);
      setToast("Görev silindi");
      return true;
    } catch (error) {
      if (error instanceof UnexpectedResponseError) {
        // The request may have succeeded even though the response was altered on the way back.
        try {
          const latest = await apiRequest<Task[]>("/tasks");
          if (!latest.some((currentTask) => currentTask.id === task.id)) {
            setTasks(latest);
            setApiError(null);
            setToast("Görev silindi");
            return true;
          }
        } catch {
          // Aşağıdaki genel hata mesajı gösterilir.
        }
      }
      setApiError(errorMessage(error));
      setToast(errorMessage(error));
      return false;
    }
  }

  const taskActions: TaskActions = {
    onToggle: (task) => updateTask(task, `/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ done: !task.done }) }),
    onDecide: (task, decision) => updateTask(
      task,
      `/tasks/${task.id}/approval`,
      { method: "POST", body: JSON.stringify({ decision }) },
      decision === "accepted" ? "Görevi kabul ettin" : "Görevi reddettin",
    ),
    onTakeOver: (task) => updateTask(
      task,
      `/tasks/${task.id}`,
      { method: "PATCH", body: JSON.stringify({ assignee: user.email }) },
      "Görevi üstlendin",
    ),
    onEdit: (task) => setEditingTaskId(task.id),
  };

  const taskComposer = (
    <form className="task-composer" onSubmit={addTask}>
      <div className="inline-add">
        <span className="add-plus">＋</span>
        <input id="task-input" value={taskDraft} onChange={(event) => setTaskDraft(event.target.value)} placeholder="Yeni bir görev ekle..." aria-label="Yeni görev" />
        {taskDraft.trim() && <button type="submit">Ekle</button>}
      </div>
      <div className="composer-options">
        <DuePicker value={taskDue} today={todayISO} onChange={setTaskDue} />
        <AssigneePicker members={members} currentEmail={user.email} value={taskAssignee} onChange={setTaskAssignee} />
      </div>
    </form>
  );

  const renderTask = (task: Task) => (
    <TaskRow key={task.id} task={task} members={members} currentEmail={user.email} today={todayISO} now={now} actions={taskActions} />
  );

  async function toggleShoppingItem(id: string) {
    const item = shopping.find((current) => current.id === id);
    if (!item) return;
    try {
      const updatedItem = await apiRequest<ShoppingItem>(`/shopping-items/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ done: !item.done }),
      });
      setShopping((current) => current.map((currentItem) => currentItem.id === id ? updatedItem : currentItem));
      setApiError(null);
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  function openPage(nextPage: Page) {
    setPage(nextPage);
    if (nextPage === "upcoming") setToast("Bu bölüm sonraki adımlarda eklenecek");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); openPage("overview"); }}>
          <span className="brand-mark"><HouseLogo size={22} /></span>
          <span>ev defteri<span className="brand-period">.</span></span>
        </a>

        <div className="home-switcher">
          <MemberStack members={members} className="home-members" />
          <div className="home-copy"><strong>Bizim Ev</strong><span>{members.map((member) => firstName(member)).join(" & ")}</span></div>
          <span className="switch-chevron">⌄</span>
        </div>

        <p className="nav-caption">MENÜ</p>
        <nav className="side-nav" aria-label="Ana menü">
          {navItems.map((item, index) => (
            <button
              className={`nav-link ${page === item.page && (page !== "upcoming" || index === 3) ? "active" : ""}`}
              key={`${item.label}-${index}`}
              onClick={() => openPage(item.page)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.page === "tasks" && pendingTasks.length > 0 && <span className="nav-count">{pendingTasks.length}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile">
            <MemberAvatar member={findMember(members, user.email).member} index={findMember(members, user.email).index} />
            <div className="profile-copy"><strong>{user.name}</strong><span>{user.email}</span></div>
            <button className="more-button" aria-label="Çıkış yap" title="Çıkış yap" onClick={onLogout}>⎋</button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Bizim Ev</span><span className="crumb-slash">/</span><strong>{heading}</strong></div>
          <div className="topbar-right">
            <span className="date-label">{today}</span>
            <ThemePicker />
            <button className="icon-button logout-button" aria-label="Çıkış yap" title="Çıkış yap" onClick={onLogout}>⎋</button>
            <NotificationCenter
              inbox={inbox}
              now={now}
              onMessage={setToast}
              onMarkRead={(ids) => {
                apiRequest<Inbox>("/notifications/read", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) })
                  .then(setInbox)
                  .catch((error: unknown) => setToast(errorMessage(error)));
              }}
              onOpenTask={(taskId) => {
                if (tasks.some((task) => task.id === taskId)) setEditingTaskId(taskId);
                else setToast("Bu görev artık mevcut değil");
              }}
            />
            <MemberStack members={members} currentEmail={user.email} />
          </div>
        </header>

        <div className="page-content">
          {apiError && <div className="storage-warning" role="alert">{apiError}</div>}
          {isLoading && <div className="storage-warning" role="status">Veritabanından yükleniyor...</div>}
          {page === "overview" && (
            <>
              <section className="welcome-row">
                <div>
                  <p className="eyebrow">{today}</p>
                  <h1>Merhaba, <span>{user.name.split(" ")[0]}</span> <span className="wave">✳</span></h1>
                  <p className="welcome-subtitle">Eviniz için güzel bir gün. İşte bugünkü planınız.</p>
                </div>
                <button className="primary-button" onClick={() => { setPage("tasks"); document.getElementById("task-input")?.focus(); }}>
                  <span>＋</span> Yeni görev
                </button>
              </section>

              <section className="summary-grid" aria-label="Günlük özet">
                <article className="summary-card task-summary">
                  <div className="summary-icon">✓</div>
                  <div><p>Bugün yapılacak</p><strong>{dueToday.length}<span> / {pendingTasks.length} açık</span></strong></div>
                  <div className="summary-decoration">↗</div>
                </article>
                <article className="summary-card shopping-summary">
                  <div className="summary-icon">▤</div>
                  <div><p>Alınacaklar</p><strong>{pendingShopping.length}<span> ürün</span></strong></div>
                  <div className="summary-decoration">⌑</div>
                </article>
                <article className="summary-card home-summary">
                  <div className="summary-icon">⌂</div>
                  <div><p>Evdeki kişiler</p><strong>{members.length}<span> kişi</span></strong></div>
                  <div className="member-mini"><MemberStack members={members} small /></div>
                </article>
              </section>

              {awaitingMe.length > 0 && (
                <section className="panel approval-panel" aria-label="Onayını bekleyen görevler">
                  <div className="panel-heading">
                    <div><div className="panel-title-row"><span className="section-dot green-dot" /><h2>Onayını bekleyen görevler</h2></div><p>Sana atanan görevleri kabul et ya da reddet</p></div>
                  </div>
                  <div className="task-list">{awaitingMe.map(renderTask)}</div>
                </section>
              )}

              <section className="dashboard-grid">
                <article className="panel tasks-panel">
                  <div className="panel-heading">
                    <div><div className="panel-title-row"><span className="section-dot green-dot" /><h2>Sıradaki görevler</h2></div><p>Tarihi yaklaşanlar önce</p></div>
                    <button className="text-button" onClick={() => setPage("tasks")}>Tümünü gör <span>→</span></button>
                  </div>
                  {taskComposer}
                  <div className="task-list">
                    {overviewTasks.map(renderTask)}
                    {!isLoading && tasks.length === 0 && <p className="empty-state">Henüz görev yok. İlk görevinizi ekleyin.</p>}
                  </div>
                  <div className="panel-footer"><span className="footer-check">✓</span> {pendingTasks.length === 0 ? "Harika, tüm görevler tamamlandı!" : `${pendingTasks.length} görev kaldı`}</div>
                </article>

                <article className="panel shopping-panel">
                  <div className="panel-heading">
                    <div><div className="panel-title-row"><span className="section-dot orange-dot" /><h2>Alışveriş listesi</h2></div><p>Bir dahaki market alışverişiniz için</p></div>
                    <button className="text-button" onClick={() => setPage("shopping")}>Listeye git <span>→</span></button>
                  </div>
                  <form className="shopping-add" onSubmit={addShoppingItem}>
                    <input value={shoppingDraft} onChange={(event) => setShoppingDraft(event.target.value)} placeholder="Listeye ürün ekle..." aria-label="Alışveriş ürünü" />
                    <button type="submit" aria-label="Ürün ekle">＋</button>
                  </form>
                  <div className="shopping-list">
                    {shopping.slice(0, 4).map((item) => <ShoppingRow key={item.id} item={item} onToggle={toggleShoppingItem} />)}
                    {shopping.length === 0 && <p className="empty-state">Listeniz boş. İlk ürünü ekleyin.</p>}
                  </div>
                  <div className="shopping-footer"><span>Bu liste ortak</span><MemberStack members={members} small /></div>
                </article>
              </section>

              <section className="bottom-note">
                <div className="note-icon">✳</div>
                <div><strong>Ufak bir hatırlatma</strong><p>Paylaştığınız her şey ikinizin de gününü kolaylaştırır.</p></div>
                <span className="note-leaf">✿</span>
              </section>
            </>
          )}

          {page === "tasks" && (
            <section className="single-panel tasks-page">
              <div className="welcome-row compact">
                <div><p className="eyebrow">ORTAK YAŞAM</p><h1>Görevler</h1><p className="welcome-subtitle">Evde yapılacakları birlikte takip edin.</p></div>
              </div>
              <article className="panel">
                <div className="panel-heading"><div><div className="panel-title-row"><span className="section-dot green-dot" /><h2>Yeni görev</h2></div><p>{pendingTasks.length} açık görev</p></div></div>
                {taskComposer}
              </article>

              <article className="panel task-browser">
                <div className="task-toolbar">
                  <div className="task-filter" role="tablist" aria-label="Durum">
                    {statusFilters.map((filter) => (
                      <button role="tab" key={filter.id} aria-selected={statusFilter === filter.id} className={statusFilter === filter.id ? "selected" : ""} onClick={() => setStatusFilter(filter.id)}>
                        {filter.label} <span className="filter-count">{statusCounts[filter.id]}</span>
                      </button>
                    ))}
                  </div>
                  <input className="task-search" type="search" value={taskSearch} onChange={(event) => setTaskSearch(event.target.value)} placeholder="Görevlerde ara..." aria-label="Görevlerde ara" />
                </div>
                {members.length > 1 && (
                  <div className="task-filter person-filter" role="tablist" aria-label="Kişi">
                    <button role="tab" aria-selected={taskFilter === "all"} className={taskFilter === "all" ? "selected" : ""} onClick={() => setTaskFilter("all")}>Herkes</button>
                    {members.map((member) => (
                      <button role="tab" key={member.email} aria-selected={taskFilter === member.email} className={taskFilter === member.email ? "selected" : ""} onClick={() => setTaskFilter(member.email)}>
                        {member.email === user.email ? "Benim" : possessive(firstName(member))}
                      </button>
                    ))}
                  </div>
                )}

                {statusFilter === "open" || statusFilter === "all"
                  ? groupTasks(filteredTasks, todayISO).map(({ key, label, items }) => (
                    <section className={`task-group group-${key}`} key={key} aria-label={label}>
                      <h3>{label} <span>{items.length}</span></h3>
                      <div className="task-list">{items.map(renderTask)}</div>
                    </section>
                  ))
                  : <div className="task-list">{sortForStatus(filteredTasks, statusFilter, todayISO).map(renderTask)}</div>}
                {filteredTasks.length === 0 && (
                  <p className="empty-state">
                    {tasks.length === 0 ? "Henüz görev yok. Yukarıdan ilk görevinizi ekleyin." : searchText ? "Aramanızla eşleşen görev yok." : "Bu filtrede görev yok."}
                  </p>
                )}
              </article>
            </section>
          )}

          {page === "shopping" && (
            <section className="single-panel">
              <div className="welcome-row compact">
                <div><p className="eyebrow">ORTAK YAŞAM</p><h1>Alışveriş Listesi</h1><p className="welcome-subtitle">İhtiyaçlarınızı ekleyin, markette aldıklarınızı işaretleyin.</p></div>
              </div>
              <article className="panel">
                <div className="panel-heading"><div><div className="panel-title-row"><span className="section-dot orange-dot" /><h2>Bizim alışveriş listemiz</h2></div><p>{pendingShopping.length} ürün alınmayı bekliyor</p></div><MemberStack members={members} small /></div>
                <form className="shopping-add full" onSubmit={addShoppingItem}><input value={shoppingDraft} onChange={(event) => setShoppingDraft(event.target.value)} placeholder="Örn. zeytinyağı..." aria-label="Alışveriş ürünü" /><button type="submit"><span>＋</span> Ürün ekle</button></form>
                <div className="shopping-list full-list">{shopping.map((item) => <ShoppingRow key={item.id} item={item} onToggle={toggleShoppingItem} />)}</div>
                {shopping.length === 0 && <p className="empty-state">Listeniz boş. İlk ürünü ekleyin.</p>}
                {shopping.length > 0 && <div className="panel-footer"><span className="footer-check">✓</span> {pendingShopping.length === 0 ? "Alışveriş tamamlandı!" : `${pendingShopping.length} ürün alınacak`}</div>}
              </article>
            </section>
          )}

          {page === "upcoming" && (
            <section className="coming-soon">
              <span className="coming-icon">✳</span>
              <p className="eyebrow">SIRADAKİ ADIMLARDA</p>
              <h1>Bu alanı birlikte şekillendirelim.</h1>
              <p>Önce görevler ve alışveriş listesiyle başlıyoruz. Yemek planı, bütçe ve notlar sonraki aşamalarda eklenecek.</p>
              <button className="primary-button" onClick={() => setPage("overview")}>Genel bakışa dön <span>→</span></button>
            </section>
          )}
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Mobil menü">
        {navItems.filter((item) => item.page !== "upcoming").map((item) => (
          <button key={item.label} className={page === item.page ? "mobile-active" : ""} onClick={() => openPage(item.page)}>
            <span>{item.icon}</span>{item.page === "overview" ? "Ana Sayfa" : item.page === "tasks" ? "Görevler" : "Alışveriş"}
          </button>
        ))}
      </nav>
      {editingTask && (
        <TaskEditor
          key={editingTask.id}
          task={editingTask}
          members={members}
          currentEmail={user.email}
          today={todayISO}
          onClose={() => setEditingTaskId(null)}
          onSave={(changes: TaskChanges) => updateTask(editingTask, `/tasks/${editingTask.id}`, { method: "PATCH", body: JSON.stringify(changes) }, "Görev güncellendi")}
          onDelete={() => deleteTask(editingTask)}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function ShoppingRow({ item, onToggle }: { item: ShoppingItem; onToggle: (id: string) => void }) {
  return (
    <div className={`shopping-row ${item.done ? "is-done" : ""}`}>
      <button className={`check-button shopping-check ${item.done ? "checked" : ""}`} onClick={() => onToggle(item.id)} aria-label={item.done ? "Ürünü alınmadı olarak işaretle" : "Ürünü alındı olarak işaretle"}>
        {item.done && <span>✓</span>}
      </button>
      <span>{item.name}</span>
      {item.done && <small>Alındı</small>}
    </div>
  );
}

export default App;
