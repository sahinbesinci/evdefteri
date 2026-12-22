const LOCAL_NOTIFY_KEY = "evdefteri-local-notify";

export function localNotifyEnabled(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_NOTIFY_KEY) === "1";
  } catch {
    return false;
  }
}

export function setLocalNotify(enabled: boolean) {
  try {
    if (enabled) window.localStorage.setItem(LOCAL_NOTIFY_KEY, "1");
    else window.localStorage.removeItem(LOCAL_NOTIFY_KEY);
  } catch {
    // Tercih saklanamazsa yalnızca bu oturumda geçerli olur.
  }
}

// Shows a desktop notification from the open page; this does not need the browser's push service.
export async function showLocalNotification(title: string, body: string, tag: string, force = false) {
  if ((!force && !localNotifyEnabled()) || !("Notification" in window) || Notification.permission !== "granted") return;
  const options = { body, tag, icon: "/icons/icon-192.png" };
  const registration = await navigator.serviceWorker?.getRegistration("/");
  if (registration) await registration.showNotification(title, options);
  else new Notification(title, options);
}
