import React, { useCallback, useEffect, useRef, useState } from 'react';

export const Search = () => (
  <svg className="alm-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const Arrow = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export const Row = ({
  title,
  sub,
  checked,
  onChange,
}: {
  title: string;
  sub?: string;
  checked: boolean;
  onChange: () => void;
}) => (
  <div className="alm-row" onClick={onChange} role="switch" aria-checked={checked} tabIndex={0}
    onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onChange(); } }}>
    <div className="alm-row-text">
      <div className="alm-row-title">{title}</div>
      {sub && <div className="alm-row-sub">{sub}</div>}
    </div>
    <div className={`alm-toggle${checked ? ' on' : ''}`} />
  </div>
);

export const Card = ({
  title,
  right,
  children,
  className = '',
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={`alm-card ${className}`}>
    {title && (
      <div className="alm-card-title">
        <span>{title}</span>
        {right}
      </div>
    )}
    {children}
  </div>
);

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 1600);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const node = msg ? <div className="alm-toast">{msg}</div> : null;
  return { show, node };
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export const openTab = (url: string) => {
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) chrome.tabs.create({ url });
  else window.open(url, '_blank', 'noreferrer');
};

export const send = <T,>(message: object): Promise<T | undefined> =>
  new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError) resolve(undefined);
        else resolve(res as T);
      });
    } catch {
      resolve(undefined);
    }
  });

export function timeAgo(ts: number | null) {
  if (!ts) return 'never';
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function inDays(ts: number | null) {
  if (!ts) return '—';
  const d = Math.round((ts - Date.now()) / 86400000);
  if (d < 1) return `${Math.max(0, Math.round((ts - Date.now()) / 3600000))} h`;
  return `${d} days`;
}
