import React, { createContext, useContext, useEffect, useState } from "react";
import { X, Copy, Check } from "lucide-react";
import { avatarColor, initials, statusOf } from "./lib";

export function Avatar({ name, seed, size = "" }: { name: string; seed?: string | number; size?: "" | "sm" | "lg" }) {
  return (
    <div className={`avatar ${size}`} style={{ background: avatarColor(seed ?? name) }}>
      {initials(name)}
    </div>
  );
}

export function Badge({ color, children, plain }: { color: string; children: React.ReactNode; plain?: boolean }) {
  return (
    <span className={`badge ${plain ? "plain" : ""}`} style={{ ["--bc" as any]: color }}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = statusOf(status);
  return <Badge color={s.color}>{s.label}</Badge>;
}

export function Modal({ title, onClose, children, footer, width }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className="modal-wrap" onClick={onClose}>
        <div className="modal card" style={width ? { width: `min(${width}px, 100%)` } : undefined} onClick={(e) => e.stopPropagation()}>
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={16} /></button>
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-foot">{footer}</div>}
        </div>
      </div>
    </>
  );
}

export function Empty({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <b>{title}</b>
      {children && <div className="small">{children}</div>}
    </div>
  );
}

export function CopyField({ value }: { value: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="copy">
      <code title={value}>{value}</code>
      <button
        className="icon-btn"
        type="button"
        onClick={() => { navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500); }}
        aria-label="Copier"
      >
        {ok ? <Check size={15} /> : <Copy size={15} />}
      </button>
    </div>
  );
}

// ---------- toasts ----------
type Toast = { text: string; error?: boolean } | null;
const ToastCtx = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [t, setT] = useState<Toast>(null);
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => setT(null), t.error ? 5000 : 2600);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <ToastCtx.Provider value={(text, error) => setT({ text, error })}>
      {children}
      {t && <div className={`toast ${t.error ? "error" : ""}`}>{t.text}</div>}
    </ToastCtx.Provider>
  );
}

export function Spark({ data, color, w = 90, h = 28 }: { data: number[]; color: string; w?: number; h?: number }) {
  if (!data.length) return null;
  const max = Math.max(1, ...data);
  const step = w / Math.max(1, data.length - 1);
  const pts = data.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 3) - 1.5).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
