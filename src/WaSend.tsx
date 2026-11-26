import { useState } from "react";
import { Send, MessageCircleReply, ExternalLink } from "lucide-react";
import { api } from "./api";
import { useApp } from "./store";
import { Modal, useToast } from "./ui";
import { displayName, fmtPhone } from "./lib";

const isMobile = () => typeof window !== "undefined" && (window.innerWidth < 900 || /Android|iPhone|iPad/i.test(navigator.userAgent));

// Ouvre la conversation dans WhatsApp (appli sur mobile, WhatsApp Web sur ordinateur)
export function openWhatsApp(phone: string, text = "") {
  const t = text ? encodeURIComponent(text) : "";
  const url = isMobile()
    ? `https://wa.me/${phone}${t ? `?text=${t}` : ""}`
    : `https://web.whatsapp.com/send?phone=${phone}${t ? `&text=${t}` : ""}`;
  // même onglet réutilisé à chaque fois pour ne pas multiplier les WhatsApp Web
  window.open(url, "nour-whatsapp");
}

export function WaComposer({ lead, onLogged, autoFocus }: { lead: any; onLogged?: () => void; autoFocus?: boolean }) {
  const app = useApp();
  const toast = useToast();
  const [text, setText] = useState("");
  const [reply, setReply] = useState("");
  const [showReply, setShowReply] = useState(false);
  const quick: { title: string; text: string }[] = (app.settings as any).quick_replies || [];
  const first = (lead.name || lead.wa_name || "").split(" ")[0];

  if (!lead.phone) return <div className="help">Ajoutez un numéro de téléphone à ce lead pour lui écrire sur WhatsApp.</div>;

  async function send() {
    openWhatsApp(lead.phone, text.trim());
    try {
      await api(`/api/leads/${lead.id}/activities`, { body: { type: "whatsapp", body: text.trim() } });
      setText("");
      toast("Conversation ouverte dans WhatsApp, message noté dans l'historique");
      app.refresh();
      onLogged?.();
    } catch (e: any) { toast(e.message, true); }
  }

  async function logReply() {
    try {
      await api(`/api/leads/${lead.id}/activities`, { body: { type: "whatsapp_in", body: reply.trim() } });
      setReply(""); setShowReply(false);
      toast("Réponse du patient notée");
      app.refresh();
      onLogged?.();
    } catch (e: any) { toast(e.message, true); }
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      {quick.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }}>
          {quick.map((q, i) => (
            <button key={i} type="button" className="chip" style={{ border: "1px solid var(--border)", cursor: "pointer" }} onClick={() => setText(q.text.replace(/\{prenom\}/g, first))}>{q.title}</button>
          ))}
        </div>
      )}
      <textarea className="textarea" dir="auto" autoFocus={autoFocus} placeholder={`Message à ${displayName(lead)}… (facultatif)`} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} />
      <div className="row wrap">
        <button type="button" className="btn gold" onClick={send}><Send size={15} /> {text.trim() ? "Envoyer dans WhatsApp" : "Ouvrir la conversation"}</button>
        <button type="button" className="btn" onClick={() => setShowReply(!showReply)}><MessageCircleReply size={15} /> Il a répondu</button>
        <span className="muted small">{fmtPhone(lead.phone)}</span>
      </div>
      {showReply && (
        <div className="row" style={{ alignItems: "flex-end" }}>
          <textarea className="textarea" style={{ minHeight: 42 }} dir="auto" placeholder="Ce qu'il a répondu (facultatif) : prix, disponibilités…" value={reply} onChange={(e) => setReply(e.target.value)} />
          <button type="button" className="btn" style={{ height: 42 }} onClick={logReply}>Noter</button>
        </div>
      )}
      <div className="help">Le message s'ouvre déjà rempli dans {isMobile() ? "l'appli WhatsApp" : "WhatsApp Web"} : il reste à appuyer sur Envoyer. Il est noté automatiquement dans l'historique du lead.</div>
    </div>
  );
}

export function WaModal({ lead, onClose }: { lead: any; onClose: () => void }) {
  return (
    <Modal title={`WhatsApp · ${displayName(lead)}`} onClose={onClose}>
      <WaComposer lead={lead} autoFocus onLogged={onClose} />
      <div style={{ marginTop: 12 }}>
        <a className="btn sm ghost" href="https://web.whatsapp.com" target="nour-whatsapp" rel="noreferrer"><ExternalLink size={14} /> Ouvrir WhatsApp Web</a>
      </div>
    </Modal>
  );
}
