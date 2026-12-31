export default function notify(title: string, body: string, details: {error?: unknown} = {}) {
  console.warn(title, body, details.error ?? '');
  if (typeof document === 'undefined') return;
  const notice = document.createElement('button');
  notice.className = 'hys-notice';
  notice.textContent = title + ' · ' + body;
  notice.onclick = () => notice.remove();
  document.body.append(notice);
  setTimeout(() => notice.remove(), 8000);
}
