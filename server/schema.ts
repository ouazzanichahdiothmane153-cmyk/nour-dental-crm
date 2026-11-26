export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'agent',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  token_version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS login_failures (
  id SERIAL PRIMARY KEY,
  ip TEXT,
  email TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  email TEXT,
  source TEXT NOT NULL DEFAULT 'manuel',
  soin TEXT,
  status TEXT NOT NULL DEFAULT 'nouveau',
  temperature TEXT,
  city TEXT,
  country TEXT,
  assigned_to INT REFERENCES users(id) ON DELETE SET NULL,
  estimated_value NUMERIC,
  notes TEXT,
  lost_reason TEXT,
  next_followup_at TIMESTAMPTZ,
  last_inbound_at TIMESTAMPTZ,
  last_outbound_at TIMESTAMPTZ,
  last_message_at TIMESTAMPTZ,
  last_message_preview TEXT,
  first_response_at TIMESTAMPTZ,
  unread INT NOT NULL DEFAULT 0,
  wa_name TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_phone_idx ON leads(phone);
CREATE INDEX IF NOT EXISTS leads_status_idx ON leads(status);
CREATE INDEX IF NOT EXISTS leads_lastmsg_idx ON leads(last_message_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS activities (
  id SERIAL PRIMARY KEY,
  lead_id INT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activities_lead_idx ON activities(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  lead_id INT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  wa_id TEXT UNIQUE,
  direction TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'text',
  body TEXT,
  media JSONB,
  status TEXT,
  error TEXT,
  sent_by INT REFERENCES users(id) ON DELETE SET NULL,
  via TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_lead_idx ON messages(lead_id, id);

CREATE TABLE IF NOT EXISTS appointments (
  id SERIAL PRIMARY KEY,
  lead_id INT REFERENCES leads(id) ON DELETE CASCADE,
  soin TEXT,
  praticien TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  duration_min INT NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'prevu',
  notes TEXT,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointments_start_idx ON appointments(start_at);

CREATE TABLE IF NOT EXISTS webhook_log (
  id SERIAL PRIMARY KEY,
  kind TEXT,
  payload JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO settings(key, value) VALUES
  ('soins', '["Implants dentaires","Facettes / Smile design","Blanchiment","Orthodontie / Aligneurs","Prothèse / Couronnes","Soins et caries","Détartrage","Dévitalisation","Extraction","Urgence / Douleur","Pédodontie","Autre"]'::jsonb),
  ('praticiens', '["Dr Nour"]'::jsonb),
  ('relance_days', '2'::jsonb),
  ('lost_reasons', '["Prix trop élevé","Pas de réponse","Faux numéro","Déjà soigné ailleurs","Trop loin","Pas intéressé","Autre"]'::jsonb),
  ('quick_replies', '[{"title":"Accueil","text":"Bonjour {prenom}, merci pour votre message ! Ici Nour Dental Clinic à Fès. Comment pouvons-nous vous aider ?"},{"title":"Demander les disponibilités","text":"Quels jours et à quelle heure seriez-vous disponible pour une consultation ?"},{"title":"Photos / radio","text":"Pour vous donner une première estimation, pouvez-vous nous envoyer une photo de votre sourire et, si vous en avez, votre radio panoramique ?"}]'::jsonb),
  ('clinic', '{"name":"Nour Dental & Aesthetic Clinic","city":"Fès","timezone":"Africa/Casablanca"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings(key, value) VALUES ('schema_version', '1'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
`;
