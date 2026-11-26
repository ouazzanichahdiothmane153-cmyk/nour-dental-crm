import { createContext, useContext } from "react";

export interface User { id: number; name: string; email: string; role: "admin" | "agent" }
export interface Settings { soins: string[]; praticiens: string[]; lost_reasons: string[]; relance_days: number; quick_replies?: { title: string; text: string }[]; wa_connected?: boolean }
export interface TeamMember { id: number; name: string; role: string }

export interface AppCtx {
  user: User;
  setUser: (u: User | null) => void;
  settings: Settings;
  reloadSettings: () => void;
  team: TeamMember[];
  poll: { unread: number; last_message: number; nouveaux: number };
  bump: number; // incrémenté après chaque modification -> les pages se rechargent
  refresh: () => void;
  openLead: (id: number) => void;
  newLead: (prefill?: any) => void;
  newRdv: (prefill?: any) => void;
  editRdv: (rdv: any) => void;
  newCall: (prefill?: any) => void;
  whatsapp: (lead: any) => void; // ouvre la conversation (CRM si branché, sinon WhatsApp)
}

export const Ctx = createContext<AppCtx>(null as any);
export const useApp = () => useContext(Ctx);
