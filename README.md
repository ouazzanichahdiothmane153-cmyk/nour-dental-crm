# Nour CRM — Nour Dental & Aesthetic Clinic (Fès)

Espace équipe pour suivre les leads, répondre sur WhatsApp, qualifier les patients et gérer les rendez-vous.

## Ce qu'il y a dedans

- **Aujourd'hui** : nouveaux leads à contacter, messages non lus, patients à relancer, RDV du jour.
- **Messages** : boîte WhatsApp partagée (texte, photos, vocaux, documents), réponses rapides, modèles Meta quand la fenêtre de 24 h est fermée. Les réponses envoyées depuis le téléphone du cabinet apparaissent aussi.
- **Pipeline** : Nouveau → Contacté → Qualifié → RDV pris → Patient (ou Perdu), par glisser-déposer.
- **Leads** : recherche, filtres, fiche complète avec historique, export CSV.
- **Planning** : jour / semaine / liste, par praticien, confirmation WhatsApp du RDV.
- **Tableau de bord** : leads par source, taux de prise de RDV, délai de première réponse, absences, raisons de perte.
- **Comptes** : un identifiant et un mot de passe par personne. Rôle Administrateur ou Équipe.

## Technique

- Front : React + Vite (`src/`)
- API : une Netlify Function (`netlify/functions/api.mts` → `server/`)
- Base : Netlify Database (Postgres), créée automatiquement au premier déploiement. Les tables se créent toutes seules au premier appel.
- Plan alternatif : définir la variable `DATABASE_URL` (Neon, Supabase…) si Netlify Database n'est pas dispo sur le compte.

## Mise en ligne

1. Pousser ce dossier sur un dépôt GitHub (privé de préférence).
2. Netlify → *Add new project* → *Import an existing project* → choisir le dépôt. Les réglages sont lus dans `netlify.toml`, rien à changer.
3. Ouvrir l'URL du site : l'écran « Première connexion » permet de créer le compte administrateur.
4. Paramètres → Équipe : créer les comptes des secrétaires / assistantes.
5. (Optionnel) Domaine : ajouter `crm.nourdentalclinic.com` dans *Domain management*.

## Brancher WhatsApp (numéro déjà sur WhatsApp Business)

Meta ne permet de garder l'appli WhatsApp Business sur le téléphone **et** d'utiliser l'API qu'en passant par un fournisseur agréé (mode « coexistence »). Sans ça, il faut supprimer le compte de l'appli et l'historique du téléphone est perdu.

Le CRM est prêt pour **360dialog** :

1. Créer un compte sur hub.360dialog.com, ajouter le numéro avec l'option *Connect your existing WhatsApp Business app* et scanner le QR code avec le téléphone du cabinet (appli à jour, version 2.24.17 ou plus).
2. Générer une clé API pour ce numéro.
3. Dans le CRM : Paramètres → WhatsApp → coller la clé → *Enregistrer* → *Tester la connexion* → *Enregistrer le webhook*.
4. Garder l'appli ouverte sur le téléphone au moins une fois tous les 13 jours.

Autre option : Meta Cloud API en direct (Phone number ID, WABA ID, jeton permanent, App secret), sur un numéro qui n'est plus dans l'appli.

Rappels WhatsApp :
- On peut écrire librement pendant 24 h après le dernier message du patient. Au-delà, il faut un **modèle approuvé** par Meta.
- Les messages envoyés via l'API sont facturés par Meta selon leur grille ; ceux envoyés depuis l'appli restent gratuits.

## Formulaire du site et pubs Meta

- Paramètres → Formulaire site : adresse d'envoi + formulaire HTML prêt à coller sur nourdentalclinic.com.
- Paramètres → Pubs Meta : les pubs « Click to WhatsApp » sont reconnues toutes seules ; pour les formulaires Lead Ads, abonnement `leadgen` direct ou via Make/Zapier.

## Développement local

```
npm install
npm run local      # API + base PGlite sur :8788
npm run dev        # interface sur :5173
```
