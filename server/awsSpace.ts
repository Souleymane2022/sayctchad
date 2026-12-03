import type { Express, Request, Response, NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { sql } from "./db";
import { sendNotificationEmail } from "./email";

/**
 * Espace apprenants AWS re/Start (Chad Cloud Talent).
 * Authentification par jeton signé (HMAC) : les sessions Express ne survivent pas
 * entre les instances serverless, le jeton est donc vérifié à chaque requête.
 */

const TOKEN_DAYS = 30;

type SpaceRole = "apprenant" | "assistant" | "formateur" | "admin";

interface TokenPayload {
  u: string; // user id
  r: SpaceRole;
  n: string; // display name
  exp: number; // epoch seconds
}

function secret(): string {
  const base = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "";
  return `aws-espace:${base}`;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function signToken(payload: TokenPayload): string {
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(createHmac("sha256", secret()).update(body).digest());
  return `${body}.${sig}`;
}

function verifyToken(token: string | undefined): TokenPayload | null {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const expected = b64url(createHmac("sha256", secret()).update(body).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()) as TokenPayload;
    if (!payload.u || !payload.exp || payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

function tokenFrom(req: Request): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith("Bearer ")) return h.slice(7);
  const q = req.query.token;
  return typeof q === "string" ? q : undefined;
}

/** Mot de passe initial lisible, à transmettre individuellement. */
function generateInitialPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"; // sans caractères ambigus
  const part = (n: number) =>
    Array.from(randomBytes(n)).map((b) => alphabet[b % alphabet.length]).join("");
  return `CCT-${part(4)}-${part(4)}`;
}

/** Nom d'affichage neutre : prénom + initiale du deuxième mot. */
function neutralDisplayName(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  if (words.length === 1) return words[0];
  return `${words[0]} ${words[1][0].toUpperCase()}.`;
}

const PUBLIC_SESSION_FIELDS = `"id", "week_number", "session_date", "start_time", "end_time", "theme", "module_key", "mode", "location", "status", "note", "updated_at"`;

function rowToSession(r: any, withLink: boolean) {
  return {
    id: r.id,
    weekNumber: r.week_number,
    sessionDate: r.session_date,
    startTime: r.start_time,
    endTime: r.end_time,
    theme: r.theme,
    moduleKey: r.module_key,
    mode: r.mode,
    location: r.location,
    status: r.status,
    note: r.note,
    updatedAt: r.updated_at,
    ...(withLink ? { meetLink: r.meet_link } : {}),
  };
}

function rowToUser(r: any, withSecrets: boolean) {
  return {
    id: r.id,
    email: r.email,
    fullName: r.full_name,
    displayName: r.display_name,
    role: r.role,
    mustChangePassword: r.must_change_password,
    isActive: r.is_active,
    createdAt: r.created_at,
    lastLogin: r.last_login,
    ...(withSecrets ? { initialPassword: r.initial_password } : {}),
  };
}

export function registerAwsSpaceRoutes(app: Express) {
  // ---------- Tables (création idempotente) ----------
  let ensured: Promise<void> | null = null;
  function ensureTables(): Promise<void> {
    if (!ensured) {
      ensured = sql`CREATE TABLE IF NOT EXISTS "aws_space_users" (
        "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" text NOT NULL UNIQUE,
        "password_hash" text NOT NULL,
        "full_name" text NOT NULL,
        "display_name" text NOT NULL,
        "role" text NOT NULL DEFAULT 'apprenant',
        "must_change_password" boolean NOT NULL DEFAULT true,
        "initial_password" text,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz DEFAULT now(),
        "last_login" timestamptz
      )`
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_sessions" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "week_number" integer NOT NULL,
          "session_date" text NOT NULL,
          "start_time" text NOT NULL DEFAULT '09:00',
          "end_time" text NOT NULL DEFAULT '15:00',
          "theme" text NOT NULL,
          "module_key" text,
          "mode" text NOT NULL DEFAULT 'en_ligne',
          "location" text,
          "meet_link" text,
          "status" text NOT NULL DEFAULT 'normal',
          "note" text,
          "updated_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_announcements" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "title" text NOT NULL,
          "body" text NOT NULL,
          "pinned" boolean NOT NULL DEFAULT false,
          "author" text,
          "created_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_modules" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "module_key" text NOT NULL UNIQUE,
          "title" text NOT NULL,
          "sort_order" integer NOT NULL DEFAULT 0,
          "objectives" text,
          "summary" text,
          "notes_fr" text,
          "official_links" text,
          "progress" integer NOT NULL DEFAULT 0,
          "updated_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_files" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "module_key" text,
          "week_number" integer,
          "title" text NOT NULL,
          "category" text NOT NULL DEFAULT 'support',
          "file_name" text,
          "file_data" text,
          "link_url" text,
          "uploaded_by" text,
          "created_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_questions" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "module_key" text,
          "author_id" varchar,
          "author_display" text,
          "anonymous" boolean NOT NULL DEFAULT false,
          "question" text NOT NULL,
          "status" text NOT NULL DEFAULT 'en_attente',
          "pinned_faq" boolean NOT NULL DEFAULT false,
          "hidden" boolean NOT NULL DEFAULT false,
          "created_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_answers" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "question_id" varchar NOT NULL,
          "author_display" text,
          "author_role" text,
          "body" text NOT NULL,
          "created_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_faq" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "question" text NOT NULL,
          "answer" text NOT NULL,
          "sort_order" integer NOT NULL DEFAULT 0,
          "created_at" timestamptz DEFAULT now()
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_attendance" (
          "session_id" varchar NOT NULL,
          "user_id" varchar NOT NULL,
          "status" text NOT NULL,
          "note" text,
          "marked_by" text,
          "updated_at" timestamptz DEFAULT now(),
          PRIMARY KEY ("session_id", "user_id")
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_survey_responses" (
          "user_id" varchar NOT NULL,
          "phase" text NOT NULL,
          "answers" text NOT NULL,
          "open_text" text,
          "created_at" timestamptz DEFAULT now(),
          PRIMARY KEY ("user_id", "phase")
        )`)
        .then(() => sql`CREATE TABLE IF NOT EXISTS "aws_space_settings" (
          "key" text PRIMARY KEY,
          "value" text NOT NULL
        )`)
        .then(async () => {
          // Les cinq grands blocs du parcours : insérés individuellement et de façon
          // idempotente (un amorçage interrompu se répare au démarrage suivant).
          const m = await sql`SELECT count(*)::int AS n FROM "aws_space_modules"`;
          if (m[0]?.n < 5) {
            const blocs = [
              ["fondamentaux", "Fondamentaux informatiques", 1, "Comprendre les bases de Linux, des réseaux, de la sécurité et des bases de données.", "Linux et ligne de commande, notions de réseaux (IP, DNS), principes de sécurité, introduction aux bases de données."],
              ["programmation", "Programmation (Python et Bash)", 2, "Écrire des scripts simples en Python et en Bash pour automatiser des tâches.", "Variables, conditions, boucles, fonctions, lecture et écriture de fichiers, scripts d'automatisation."],
              ["cloud-aws", "Cloud AWS", 3, "Maîtriser les services AWS essentiels : calcul, stockage, réseau, sécurité et architecture.", "Infrastructure mondiale AWS, EC2, S3, VPC, IAM, bonnes pratiques d'architecture et de sécurité."],
              ["certification", "Préparation à la certification Cloud Practitioner", 4, "Se préparer à l'examen AWS Certified Cloud Practitioner.", "Révisions ciblées, examens blancs, méthode de l'examen, gestion du temps et du stress."],
              ["employabilite", "Employabilité", 5, "Préparer son entrée dans le monde professionnel du cloud.", "CV et profil LinkedIn, entretiens d'embauche, travail en équipe, communication professionnelle."],
            ] as const;
            for (const [key, title, order, obj, summary] of blocs) {
              await sql`INSERT INTO "aws_space_modules" ("module_key", "title", "sort_order", "objectives", "summary")
                VALUES (${key}, ${title}, ${order}, ${obj}, ${summary}) ON CONFLICT DO NOTHING`;
            }
          }
          // FAQ générale : créée une seule fois.
          const f = await sql`SELECT count(*)::int AS n FROM "aws_space_faq"`;
          if (f[0]?.n === 0) {
            const faqs = [
              ["Comment accéder à la plateforme officielle AWS re/Start (Canvas) ?", "Vous avez reçu une invitation par email de la plateforme Canvas. Si ce n'est pas le cas, signalez-le au formateur ou à l'équipe SAYC, qui fera le nécessaire avec AWS."],
              ["Quels sont les horaires des séances ?", "Du lundi au vendredi, de 9h00 à 15h00 (heure de N'Djamena). Les changements ponctuels sont indiqués sur le planning de cet espace, avec un badge Modifié."],
              ["La présence est-elle obligatoire ?", "Oui. La formation demande un engagement à temps plein et la présence est suivie à chaque séance. En cas d'empêchement sérieux, prévenez l'équipe à l'avance pour que l'absence soit justifiée."],
              ["Comment se passe la certification ?", "La formation prépare à l'examen AWS Certified Cloud Practitioner, passé en fin de parcours. Les révisions et des examens blancs sont prévus dans le bloc Préparation à la certification."],
              ["Le bon d'examen est-il pris en charge ?", "Oui, le programme prend en charge le bon d'examen (voucher) pour la certification AWS Certified Cloud Practitioner pour les apprenants assidus."],
              ["Quel matériel faut-il ?", "Un ordinateur portable et une connexion internet pour les séances en ligne. Si vous rencontrez une difficulté de matériel ou de connexion, parlez-en à l'équipe : des solutions peuvent être trouvées."],
              ["Que faire en cas de coupure pendant une séance en ligne ?", "Reconnectez-vous avec le même lien dès le retour du réseau : la séance continue. Si la coupure est longue, prévenez l'équipe sur le groupe WhatsApp et consultez les ressources de la séance dans cet espace."],
            ] as const;
            let i = 0;
            for (const [q, a] of faqs) {
              await sql`INSERT INTO "aws_space_faq" ("question", "answer", "sort_order") VALUES (${q}, ${a}, ${++i})`;
            }
          }
        })
        .then(async () => {
          // Compte administrateur initial : créé seulement si la table est vide.
          const rows = await sql`SELECT count(*)::int AS n FROM "aws_space_users"`;
          if (rows[0]?.n === 0 && process.env.ADMIN_PASSWORD) {
            const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
            await sql`INSERT INTO "aws_space_users"
              ("email", "password_hash", "full_name", "display_name", "role", "must_change_password")
              VALUES ('sayctchad@gmail.com', ${hash}, 'Équipe SAYC Tchad', 'Équipe SAYC', 'admin', false)`;
          }
        })
        .then(() => undefined)
        .catch((err) => {
          ensured = null;
          throw err;
        });
    }
    return ensured;
  }
  ensureTables().catch((e) => console.error("ensureAwsSpaceTables au démarrage:", e));

  // ---------- Middlewares ----------
  interface SpaceRequest extends Request {
    spaceUser?: TokenPayload;
  }

  const requireSpace = (...roles: SpaceRole[]) =>
    async (req: SpaceRequest, res: Response, next: NextFunction) => {
      await ensureTables();
      const payload = verifyToken(tokenFrom(req));
      if (!payload) return res.status(401).json({ error: "Connexion requise" });
      if (roles.length > 0 && !roles.includes(payload.r)) {
        return res.status(403).json({ error: "Accès réservé à l'équipe" });
      }
      req.spaceUser = payload;
      next();
    };

  const CONTENT_ROLES: SpaceRole[] = ["assistant", "formateur", "admin"];
  const USER_ROLES: SpaceRole[] = ["formateur", "admin"];

  // ---------- Authentification ----------
  app.post("/api/aws-espace/login", async (req, res) => {
    try {
      await ensureTables();
      const email = String(req.body?.email || "").trim().toLowerCase();
      const password = String(req.body?.password || "");
      if (!email || !password) return res.status(400).json({ error: "Email et mot de passe requis" });
      const rows = await sql`SELECT * FROM "aws_space_users" WHERE lower("email") = ${email} LIMIT 1`;
      const user = rows[0];
      if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
        return res.status(401).json({ error: "Email ou mot de passe incorrect" });
      }
      await sql`UPDATE "aws_space_users" SET "last_login" = now() WHERE "id" = ${user.id}`;
      const token = signToken({
        u: user.id,
        r: user.role,
        n: user.display_name,
        exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400,
      });
      res.json({ token, user: rowToUser(user, false) });
    } catch (e: any) {
      console.error("aws-espace login:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.get("/api/aws-espace/me", requireSpace(), async (req: SpaceRequest, res) => {
    const rows = await sql`SELECT * FROM "aws_space_users" WHERE "id" = ${req.spaceUser!.u} LIMIT 1`;
    if (!rows[0] || !rows[0].is_active) return res.status(401).json({ error: "Compte introuvable" });
    res.json({ user: rowToUser(rows[0], false) });
  });

  app.post("/api/aws-espace/change-password", requireSpace(), async (req: SpaceRequest, res) => {
    try {
      const newPassword = String(req.body?.newPassword || "");
      if (newPassword.length < 8) {
        return res.status(400).json({ error: "Le mot de passe doit faire au moins 8 caractères" });
      }
      const hash = await bcrypt.hash(newPassword, 10);
      await sql`UPDATE "aws_space_users"
        SET "password_hash" = ${hash}, "must_change_password" = false, "initial_password" = NULL
        WHERE "id" = ${req.spaceUser!.u}`;
      res.json({ success: true });
    } catch (e: any) {
      console.error("aws-espace change-password:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  // ---------- Lecture (apprenants connectés) ----------
  app.get("/api/aws-espace/home", requireSpace(), async (_req, res) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const upcoming = await sql`SELECT * FROM "aws_space_sessions"
        WHERE "session_date" >= ${today} AND "status" NOT IN ('ferie', 'annule')
        ORDER BY "session_date" ASC, "start_time" ASC LIMIT 5`;
      const annonces = await sql`SELECT * FROM "aws_space_announcements"
        ORDER BY "pinned" DESC, "created_at" DESC LIMIT 5`;
      res.json({
        upcoming: upcoming.map((r: any) => rowToSession(r, true)),
        announcements: annonces,
      });
    } catch (e: any) {
      console.error("aws-espace home:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.get("/api/aws-espace/planning", requireSpace(), async (_req, res) => {
    const rows = await sql`SELECT * FROM "aws_space_sessions" ORDER BY "session_date" ASC, "start_time" ASC`;
    res.json({ sessions: rows.map((r: any) => rowToSession(r, true)) });
  });

  app.get("/api/aws-espace/annonces", requireSpace(), async (_req, res) => {
    const rows = await sql`SELECT * FROM "aws_space_announcements" ORDER BY "pinned" DESC, "created_at" DESC`;
    res.json({ announcements: rows });
  });

  // ---------- Lecture publique (sans liens de connexion) ----------
  app.get("/api/aws-espace/public", async (_req, res) => {
    try {
      await ensureTables();
      const rows = await sql`SELECT * FROM "aws_space_sessions" ORDER BY "session_date" ASC, "start_time" ASC`;
      res.json({ sessions: rows.map((r: any) => rowToSession(r, false)) });
    } catch (e: any) {
      console.error("aws-espace public:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.get("/api/aws-espace/planning.ics", async (_req, res) => {
    try {
      await ensureTables();
      const rows = await sql`SELECT * FROM "aws_space_sessions"
        WHERE "status" NOT IN ('ferie', 'annule') ORDER BY "session_date" ASC`;
      const toUtc = (date: string, time: string) => {
        // N'Djamena est en UTC+1 toute l'année.
        const [h, m] = time.split(":").map(Number);
        const d = new Date(`${date}T00:00:00Z`);
        d.setUTCHours(h - 1, m || 0);
        return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z/, "Z");
      };
      const events = rows.map((r: any) => [
        "BEGIN:VEVENT",
        `UID:awsrestart-${r.id}@sayctchad.org`,
        `DTSTART:${toUtc(r.session_date, r.start_time)}`,
        `DTEND:${toUtc(r.session_date, r.end_time)}`,
        `SUMMARY:AWS re/Start : ${String(r.theme).replace(/[,;\\]/g, " ")}`,
        `DESCRIPTION:Semaine ${r.week_number}. Lien de connexion dans l'espace apprenants sur sayctchad.org`,
        `LOCATION:${r.mode === "en_salle" ? String(r.location || "N'Djamena").replace(/[,;\\]/g, " ") : "En ligne"}`,
        "END:VEVENT",
      ].join("\r\n"));
      const ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SAYC Tchad//AWS re-Start//FR",
        "CALSCALE:GREGORIAN",
        ...events,
        "END:VCALENDAR",
      ].join("\r\n");
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=aws-restart-planning.ics");
      res.send(ics);
    } catch (e: any) {
      console.error("aws-espace ics:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  // ---------- Administration : planning ----------
  app.post("/api/aws-espace/admin/sessions", requireSpace(...CONTENT_ROLES), async (req, res) => {
    try {
      const b = req.body || {};
      const id = typeof b.id === "string" && b.id ? b.id : null;
      const fields = {
        weekNumber: Number(b.weekNumber) || 1,
        sessionDate: String(b.sessionDate || "").slice(0, 10),
        startTime: String(b.startTime || "09:00"),
        endTime: String(b.endTime || "15:00"),
        theme: String(b.theme || "").trim(),
        moduleKey: b.moduleKey ? String(b.moduleKey) : null,
        mode: b.mode === "en_salle" ? "en_salle" : "en_ligne",
        location: b.location ? String(b.location) : null,
        meetLink: b.meetLink ? String(b.meetLink) : null,
        status: ["normal", "modifie", "ferie", "annule"].includes(b.status) ? b.status : "normal",
        note: b.note ? String(b.note) : null,
      };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.sessionDate) || !fields.theme) {
        return res.status(400).json({ error: "Date (AAAA-MM-JJ) et thème requis" });
      }
      if (id) {
        const rows = await sql`UPDATE "aws_space_sessions" SET
          "week_number" = ${fields.weekNumber}, "session_date" = ${fields.sessionDate},
          "start_time" = ${fields.startTime}, "end_time" = ${fields.endTime},
          "theme" = ${fields.theme}, "module_key" = ${fields.moduleKey},
          "mode" = ${fields.mode}, "location" = ${fields.location},
          "meet_link" = ${fields.meetLink}, "status" = ${fields.status},
          "note" = ${fields.note}, "updated_at" = now()
          WHERE "id" = ${id} RETURNING *`;
        if (!rows[0]) return res.status(404).json({ error: "Séance introuvable" });
        return res.json({ session: rowToSession(rows[0], true) });
      }
      const rows = await sql`INSERT INTO "aws_space_sessions"
        ("week_number", "session_date", "start_time", "end_time", "theme", "module_key", "mode", "location", "meet_link", "status", "note")
        VALUES (${fields.weekNumber}, ${fields.sessionDate}, ${fields.startTime}, ${fields.endTime}, ${fields.theme},
          ${fields.moduleKey}, ${fields.mode}, ${fields.location}, ${fields.meetLink}, ${fields.status}, ${fields.note})
        RETURNING *`;
      res.status(201).json({ session: rowToSession(rows[0], true) });
    } catch (e: any) {
      console.error("aws-espace admin sessions:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.delete("/api/aws-espace/admin/sessions/:id", requireSpace(...CONTENT_ROLES), async (req, res) => {
    await sql`DELETE FROM "aws_space_sessions" WHERE "id" = ${String(req.params.id)}`;
    res.json({ success: true });
  });

  // ---------- Administration : annonces ----------
  app.post("/api/aws-espace/admin/annonces", requireSpace(...CONTENT_ROLES), async (req: SpaceRequest, res) => {
    try {
      const title = String(req.body?.title || "").trim();
      const body = String(req.body?.body || "").trim();
      const pinned = Boolean(req.body?.pinned);
      if (!title || !body) return res.status(400).json({ error: "Titre et contenu requis" });
      const rows = await sql`INSERT INTO "aws_space_announcements" ("title", "body", "pinned", "author")
        VALUES (${title}, ${body}, ${pinned}, ${req.spaceUser!.n}) RETURNING *`;
      res.status(201).json({ announcement: rows[0] });
    } catch (e: any) {
      console.error("aws-espace admin annonces:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.put("/api/aws-espace/admin/annonces/:id", requireSpace(...CONTENT_ROLES), async (req, res) => {
    const title = String(req.body?.title || "").trim();
    const body = String(req.body?.body || "").trim();
    const pinned = Boolean(req.body?.pinned);
    if (!title || !body) return res.status(400).json({ error: "Titre et contenu requis" });
    const rows = await sql`UPDATE "aws_space_announcements"
      SET "title" = ${title}, "body" = ${body}, "pinned" = ${pinned}
      WHERE "id" = ${String(req.params.id)} RETURNING *`;
    if (!rows[0]) return res.status(404).json({ error: "Annonce introuvable" });
    res.json({ announcement: rows[0] });
  });

  app.delete("/api/aws-espace/admin/annonces/:id", requireSpace(...CONTENT_ROLES), async (req, res) => {
    await sql`DELETE FROM "aws_space_announcements" WHERE "id" = ${String(req.params.id)}`;
    res.json({ success: true });
  });

  // ---------- Administration : comptes ----------
  app.get("/api/aws-espace/admin/users", requireSpace(...USER_ROLES), async (_req, res) => {
    const rows = await sql`SELECT * FROM "aws_space_users" ORDER BY "role" ASC, "full_name" ASC`;
    res.json({ users: rows.map((r: any) => rowToUser(r, true)) });
  });

  // Création d'un ou plusieurs comptes : { users: [{ email, fullName, role? }] }
  app.post("/api/aws-espace/admin/users", requireSpace(...USER_ROLES), async (req: SpaceRequest, res) => {
    try {
      const incoming = Array.isArray(req.body?.users) ? req.body.users : [req.body];
      if (incoming.length > 60) return res.status(400).json({ error: "60 comptes maximum par envoi" });
      const created: any[] = [];
      const errors: { email: string; error: string }[] = [];
      for (const u of incoming) {
        const email = String(u?.email || "").trim().toLowerCase();
        const fullName = String(u?.fullName || "").trim();
        let role: SpaceRole = ["apprenant", "assistant", "formateur", "admin"].includes(u?.role) ? u.role : "apprenant";
        // Seul un admin peut créer des comptes formateur ou admin.
        if ((role === "admin" || role === "formateur") && req.spaceUser!.r !== "admin") role = "apprenant";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName) {
          errors.push({ email: email || "(vide)", error: "Email ou nom invalide" });
          continue;
        }
        const initialPassword = generateInitialPassword();
        const hash = await bcrypt.hash(initialPassword, 10);
        try {
          const rows = await sql`INSERT INTO "aws_space_users"
            ("email", "password_hash", "full_name", "display_name", "role", "initial_password")
            VALUES (${email}, ${hash}, ${fullName}, ${neutralDisplayName(fullName)}, ${role}, ${initialPassword})
            RETURNING *`;
          created.push(rowToUser(rows[0], true));
        } catch (err: any) {
          errors.push({ email, error: err?.code === "23505" ? "Email déjà utilisé" : "Erreur d'enregistrement" });
        }
      }
      res.status(created.length > 0 ? 201 : 400).json({ created, errors });
    } catch (e: any) {
      console.error("aws-espace admin users:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.post("/api/aws-espace/admin/users/:id/reset-password", requireSpace(...USER_ROLES), async (req, res) => {
    const initialPassword = generateInitialPassword();
    const hash = await bcrypt.hash(initialPassword, 10);
    const rows = await sql`UPDATE "aws_space_users"
      SET "password_hash" = ${hash}, "initial_password" = ${initialPassword}, "must_change_password" = true
      WHERE "id" = ${String(req.params.id)} RETURNING *`;
    if (!rows[0]) return res.status(404).json({ error: "Compte introuvable" });
    res.json({ user: rowToUser(rows[0], true) });
  });

  app.post("/api/aws-espace/admin/users/:id/toggle-active", requireSpace(...USER_ROLES), async (req, res) => {
    const rows = await sql`UPDATE "aws_space_users"
      SET "is_active" = NOT "is_active" WHERE "id" = ${String(req.params.id)} RETURNING *`;
    if (!rows[0]) return res.status(404).json({ error: "Compte introuvable" });
    res.json({ user: rowToUser(rows[0], true) });
  });

  // ---------- Cours et modules ----------
  app.get("/api/aws-espace/modules", requireSpace(), async (_req, res) => {
    const rows = await sql`SELECT * FROM "aws_space_modules" ORDER BY "sort_order" ASC`;
    res.json({ modules: rows });
  });

  app.post("/api/aws-espace/admin/modules/:key", requireSpace(...CONTENT_ROLES), async (req, res) => {
    try {
      const key = String(req.params.key);
      const b = req.body || {};
      const progress = Math.max(0, Math.min(100, Number(b.progress) || 0));
      const rows = await sql`UPDATE "aws_space_modules" SET
        "objectives" = ${b.objectives ? String(b.objectives) : null},
        "summary" = ${b.summary ? String(b.summary) : null},
        "notes_fr" = ${b.notesFr ? String(b.notesFr) : null},
        "official_links" = ${b.officialLinks ? String(b.officialLinks) : null},
        "progress" = ${progress},
        "updated_at" = now()
        WHERE "module_key" = ${key} RETURNING *`;
      if (!rows[0]) return res.status(404).json({ error: "Module introuvable" });
      res.json({ module: rows[0] });
    } catch (e: any) {
      console.error("aws-espace module update:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  // ---------- Ressources et fichiers ----------
  app.get("/api/aws-espace/files", requireSpace(), async (req, res) => {
    const rows = await sql`SELECT "id", "module_key", "week_number", "title", "category",
      "file_name", ("file_data" IS NOT NULL) AS "has_file", "link_url", "uploaded_by", "created_at"
      FROM "aws_space_files" ORDER BY "created_at" DESC`;
    res.json({ files: rows });
  });

  app.get("/api/aws-espace/files/:id/download", requireSpace(), async (req, res) => {
    const rows = await sql`SELECT "file_name", "file_data" FROM "aws_space_files" WHERE "id" = ${String(req.params.id)}`;
    const f = rows[0];
    if (!f?.file_data) return res.status(404).json({ error: "Fichier introuvable" });
    const m = /^data:([^;]+);base64,(.+)$/.exec(f.file_data);
    if (!m) return res.status(500).json({ error: "Format de fichier invalide" });
    res.setHeader("Content-Type", m[1]);
    res.setHeader("Content-Disposition", `attachment; filename="${String(f.file_name || "fichier").replace(/"/g, "")}"`);
    res.send(Buffer.from(m[2], "base64"));
  });

  app.post("/api/aws-espace/admin/files", requireSpace(...CONTENT_ROLES), async (req: SpaceRequest, res) => {
    try {
      const b = req.body || {};
      const title = String(b.title || "").trim();
      const category = ["support", "fiche", "exercice", "enregistrement", "autre"].includes(b.category) ? b.category : "support";
      const linkUrl = b.linkUrl ? String(b.linkUrl).trim() : null;
      const fileData = b.fileData ? String(b.fileData) : null;
      const fileName = b.fileName ? String(b.fileName) : null;
      if (!title) return res.status(400).json({ error: "Titre requis" });
      if (!linkUrl && !fileData) return res.status(400).json({ error: "Fichier ou lien requis" });
      if (fileData && fileData.length > 3_600_000) {
        return res.status(413).json({ error: "Fichier trop lourd (2,5 Mo maximum). Pour les gros fichiers, utilisez un lien." });
      }
      if (fileData && !/^data:[\w.+-]+\/[\w.+-]+;base64,/.test(fileData)) {
        return res.status(400).json({ error: "Format de fichier invalide" });
      }
      const rows = await sql`INSERT INTO "aws_space_files"
        ("module_key", "week_number", "title", "category", "file_name", "file_data", "link_url", "uploaded_by")
        VALUES (${b.moduleKey ? String(b.moduleKey) : null}, ${b.weekNumber ? Number(b.weekNumber) : null},
          ${title}, ${category}, ${fileName}, ${fileData}, ${linkUrl}, ${req.spaceUser!.n})
        RETURNING "id"`;
      res.status(201).json({ id: rows[0].id });
    } catch (e: any) {
      console.error("aws-espace admin files:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.delete("/api/aws-espace/admin/files/:id", requireSpace(...CONTENT_ROLES), async (req, res) => {
    await sql`DELETE FROM "aws_space_files" WHERE "id" = ${String(req.params.id)}`;
    res.json({ success: true });
  });

  // ---------- Questions et réponses ----------
  app.get("/api/aws-espace/questions", requireSpace(), async (req: SpaceRequest, res) => {
    const me = req.spaceUser!;
    const team = CONTENT_ROLES.includes(me.r);
    const questions = team
      ? await sql`SELECT * FROM "aws_space_questions" ORDER BY "created_at" DESC LIMIT 200`
      : await sql`SELECT * FROM "aws_space_questions" WHERE "hidden" = false ORDER BY "created_at" DESC LIMIT 200`;
    const answers = await sql`SELECT * FROM "aws_space_answers" ORDER BY "created_at" ASC`;
    const byQ = new Map<string, any[]>();
    for (const a of answers) {
      if (!byQ.has(a.question_id)) byQ.set(a.question_id, []);
      byQ.get(a.question_id)!.push(a);
    }
    const result = questions.map((q: any) => ({
      id: q.id,
      moduleKey: q.module_key,
      question: q.question,
      status: q.status,
      pinnedFaq: q.pinned_faq,
      hidden: q.hidden,
      createdAt: q.created_at,
      anonymous: q.anonymous,
      mine: q.author_id === me.u,
      // L'anonymat est respecté pour les apprenants ; l'équipe voit l'auteur.
      author: q.anonymous && !team && q.author_id !== me.u ? "Anonyme" : q.author_display,
      answers: (byQ.get(q.id) || []).map((a: any) => ({
        id: a.id, author: a.author_display, role: a.author_role, body: a.body, createdAt: a.created_at,
      })),
    }));
    const pending = result.filter((q: any) => q.status === "en_attente" && !q.hidden).length;
    res.json({ questions: result, pendingCount: pending, isTeam: team });
  });

  app.post("/api/aws-espace/questions", requireSpace(), async (req: SpaceRequest, res) => {
    try {
      const me = req.spaceUser!;
      const question = String(req.body?.question || "").trim();
      const moduleKey = req.body?.moduleKey ? String(req.body.moduleKey) : null;
      const anonymous = Boolean(req.body?.anonymous);
      if (question.length < 5) return res.status(400).json({ error: "Écrivez votre question (5 caractères minimum)" });
      if (question.length > 2000) return res.status(400).json({ error: "Question trop longue (2000 caractères maximum)" });
      const rows = await sql`INSERT INTO "aws_space_questions"
        ("module_key", "author_id", "author_display", "anonymous", "question")
        VALUES (${moduleKey}, ${me.u}, ${me.n}, ${anonymous}, ${question}) RETURNING "id"`;
      // Notification email à l'équipe ; sans configuration SMTP, le compteur
      // de questions en attente sert de repli.
      sendNotificationEmail(
        "Nouvelle question AWS re/Start",
        `Une nouvelle question a été posée dans l'espace apprenants${moduleKey ? ` (module : ${moduleKey})` : ""} :\n\n"${question}"\n\nPar : ${me.n}${anonymous ? " (publiée anonymement pour les apprenants)" : ""}\n\nRépondre : https://sayctchad.org/aws-restart/espace/questions`,
      ).catch(() => {});
      res.status(201).json({ id: rows[0].id });
    } catch (e: any) {
      console.error("aws-espace questions:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.post("/api/aws-espace/admin/questions/:id/answer", requireSpace(...CONTENT_ROLES), async (req: SpaceRequest, res) => {
    try {
      const body = String(req.body?.body || "").trim();
      if (!body) return res.status(400).json({ error: "Réponse vide" });
      const qid = String(req.params.id);
      await sql`INSERT INTO "aws_space_answers" ("question_id", "author_display", "author_role", "body")
        VALUES (${qid}, ${req.spaceUser!.n}, ${req.spaceUser!.r}, ${body})`;
      await sql`UPDATE "aws_space_questions" SET "status" = 'repondue' WHERE "id" = ${qid} AND "status" = 'en_attente'`;
      res.status(201).json({ success: true });
    } catch (e: any) {
      console.error("aws-espace answer:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.post("/api/aws-espace/admin/questions/:id/moderate", requireSpace(...CONTENT_ROLES), async (req, res) => {
    const qid = String(req.params.id);
    const b = req.body || {};
    const status = ["en_attente", "repondue", "resolue"].includes(b.status) ? b.status : null;
    if (status !== null) await sql`UPDATE "aws_space_questions" SET "status" = ${status} WHERE "id" = ${qid}`;
    if (typeof b.pinnedFaq === "boolean") await sql`UPDATE "aws_space_questions" SET "pinned_faq" = ${b.pinnedFaq} WHERE "id" = ${qid}`;
    if (typeof b.hidden === "boolean") await sql`UPDATE "aws_space_questions" SET "hidden" = ${b.hidden} WHERE "id" = ${qid}`;
    res.json({ success: true });
  });

  // ---------- FAQ ----------
  app.get("/api/aws-espace/faq", async (req, res) => {
    try {
      await ensureTables();
      const faq = await sql`SELECT * FROM "aws_space_faq" ORDER BY "sort_order" ASC, "created_at" ASC`;
      // Les questions épinglées ne sont visibles que des connectés (elles viennent du fil interne).
      const payload = verifyToken(tokenFrom(req));
      let pinned: any[] = [];
      if (payload) {
        const rows = await sql`SELECT q.*, (
            SELECT a."body" FROM "aws_space_answers" a WHERE a."question_id" = q."id" ORDER BY a."created_at" DESC LIMIT 1
          ) AS "last_answer"
          FROM "aws_space_questions" q
          WHERE q."pinned_faq" = true AND q."hidden" = false ORDER BY q."created_at" DESC`;
        pinned = rows.map((q: any) => ({ id: q.id, question: q.question, answer: q.last_answer }));
      }
      res.json({ faq, pinned });
    } catch (e: any) {
      console.error("aws-espace faq:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.post("/api/aws-espace/admin/faq", requireSpace(...CONTENT_ROLES), async (req, res) => {
    const b = req.body || {};
    const question = String(b.question || "").trim();
    const answer = String(b.answer || "").trim();
    if (!question || !answer) return res.status(400).json({ error: "Question et réponse requises" });
    if (b.id) {
      const rows = await sql`UPDATE "aws_space_faq" SET "question" = ${question}, "answer" = ${answer}
        WHERE "id" = ${String(b.id)} RETURNING *`;
      if (!rows[0]) return res.status(404).json({ error: "Entrée introuvable" });
      return res.json({ entry: rows[0] });
    }
    const rows = await sql`INSERT INTO "aws_space_faq" ("question", "answer", "sort_order")
      VALUES (${question}, ${answer}, (SELECT COALESCE(MAX("sort_order"), 0) + 1 FROM "aws_space_faq")) RETURNING *`;
    res.status(201).json({ entry: rows[0] });
  });

  app.delete("/api/aws-espace/admin/faq/:id", requireSpace(...CONTENT_ROLES), async (req, res) => {
    await sql`DELETE FROM "aws_space_faq" WHERE "id" = ${String(req.params.id)}`;
    res.json({ success: true });
  });

  // ---------- Présences ----------
  const ATT_STATUSES = ["present", "absent", "absent_justifie", "retard"];

  app.get("/api/aws-espace/admin/attendance", requireSpace(...CONTENT_ROLES), async (req, res) => {
    const sessionId = String(req.query.sessionId || "");
    if (!sessionId) return res.status(400).json({ error: "sessionId requis" });
    const learners = await sql`SELECT "id", "full_name" FROM "aws_space_users"
      WHERE "role" = 'apprenant' AND "is_active" = true AND "email" NOT LIKE '%@exemple.td'
      ORDER BY "full_name" ASC`;
    const marks = await sql`SELECT * FROM "aws_space_attendance" WHERE "session_id" = ${sessionId}`;
    const byUser = new Map(marks.map((m: any) => [m.user_id, m]));
    res.json({
      learners: learners.map((l: any) => ({
        userId: l.id,
        fullName: l.full_name,
        status: (byUser.get(l.id) as any)?.status || null,
        note: (byUser.get(l.id) as any)?.note || null,
      })),
    });
  });

  app.post("/api/aws-espace/admin/attendance", requireSpace(...CONTENT_ROLES), async (req: SpaceRequest, res) => {
    try {
      const sessionId = String(req.body?.sessionId || "");
      const userId = String(req.body?.userId || "");
      const status = String(req.body?.status || "");
      const note = req.body?.note ? String(req.body.note) : null;
      if (!sessionId || !userId) return res.status(400).json({ error: "sessionId et userId requis" });
      if (status === "") {
        await sql`DELETE FROM "aws_space_attendance" WHERE "session_id" = ${sessionId} AND "user_id" = ${userId}`;
        return res.json({ success: true });
      }
      if (!ATT_STATUSES.includes(status)) return res.status(400).json({ error: "Statut invalide" });
      await sql`INSERT INTO "aws_space_attendance" ("session_id", "user_id", "status", "note", "marked_by")
        VALUES (${sessionId}, ${userId}, ${status}, ${note}, ${req.spaceUser!.n})
        ON CONFLICT ("session_id", "user_id") DO UPDATE
        SET "status" = ${status}, "note" = ${note}, "marked_by" = ${req.spaceUser!.n}, "updated_at" = now()`;
      res.json({ success: true });
    } catch (e: any) {
      console.error("aws-espace attendance:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.get("/api/aws-espace/admin/attendance/stats", requireSpace(...CONTENT_ROLES), async (_req, res) => {
    const learners = await sql`SELECT "id", "full_name" FROM "aws_space_users"
      WHERE "role" = 'apprenant' AND "is_active" = true AND "email" NOT LIKE '%@exemple.td'
      ORDER BY "full_name" ASC`;
    const marks = await sql`SELECT "user_id", "status" FROM "aws_space_attendance"`;
    const agg = new Map<string, Record<string, number>>();
    for (const m of marks) {
      if (!agg.has(m.user_id)) agg.set(m.user_id, { present: 0, absent: 0, absent_justifie: 0, retard: 0 });
      agg.get(m.user_id)![m.status] = (agg.get(m.user_id)![m.status] || 0) + 1;
    }
    let totalMarked = 0, totalPresent = 0;
    const stats = learners.map((l: any) => {
      const a = agg.get(l.id) || { present: 0, absent: 0, absent_justifie: 0, retard: 0 };
      const total = a.present + a.absent + a.absent_justifie + a.retard;
      const presentLike = a.present + a.retard;
      totalMarked += total; totalPresent += presentLike;
      return {
        userId: l.id,
        fullName: l.full_name,
        present: a.present, absent: a.absent, justifie: a.absent_justifie, retard: a.retard,
        rate: total > 0 ? Math.round((presentLike / total) * 100) : null,
        alert: a.absent >= 3,
      };
    });
    res.json({ stats, globalRate: totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : null });
  });

  app.get("/api/aws-espace/admin/attendance.csv", requireSpace(...USER_ROLES), async (_req, res) => {
    const sessions = await sql`SELECT "id", "session_date", "theme" FROM "aws_space_sessions"
      WHERE "status" NOT IN ('ferie', 'annule') ORDER BY "session_date" ASC`;
    const learners = await sql`SELECT "id", "full_name" FROM "aws_space_users"
      WHERE "role" = 'apprenant' AND "is_active" = true AND "email" NOT LIKE '%@exemple.td'
      ORDER BY "full_name" ASC`;
    const marks = await sql`SELECT * FROM "aws_space_attendance"`;
    const key = (s: string, u: string) => `${s}|${u}`;
    const byKey = new Map(marks.map((m: any) => [key(m.session_id, m.user_id), m.status]));
    const SHORT: Record<string, string> = { present: "P", absent: "A", absent_justifie: "AJ", retard: "R" };
    const esc = (s: any) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const header = ["Apprenant", ...sessions.map((s: any) => `${s.session_date}`), "Présences", "Absences", "Abs. justifiées", "Retards", "Taux"];
    const lines = learners.map((l: any) => {
      const cells = sessions.map((s: any) => SHORT[byKey.get(key(s.id, l.id)) as string] || "");
      const counts = { P: 0, A: 0, AJ: 0, R: 0 } as Record<string, number>;
      for (const c of cells) if (c) counts[c]++;
      const total = counts.P + counts.A + counts.AJ + counts.R;
      const rate = total > 0 ? Math.round(((counts.P + counts.R) / total) * 100) + "%" : "";
      return [l.full_name, ...cells, counts.P, counts.A, counts.AJ, counts.R, rate].map(esc).join(";");
    });
    const csv = [header.map(esc).join(";"), ...lines].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=presences-aws-restart.csv");
    res.send("﻿" + csv);
  });

  // ---------- Questionnaires de début et de fin ----------
  async function surveyPhase(): Promise<string> {
    const rows = await sql`SELECT "value" FROM "aws_space_settings" WHERE "key" = 'survey_phase'`;
    return rows[0]?.value || "debut";
  }

  app.get("/api/aws-espace/survey/status", requireSpace(), async (req: SpaceRequest, res) => {
    const phase = await surveyPhase();
    const rows = await sql`SELECT "phase" FROM "aws_space_survey_responses" WHERE "user_id" = ${req.spaceUser!.u}`;
    const done = rows.map((r: any) => r.phase);
    res.json({ phase, doneDebut: done.includes("debut"), doneFin: done.includes("fin") });
  });

  app.post("/api/aws-espace/survey", requireSpace(), async (req: SpaceRequest, res) => {
    try {
      const phase = await surveyPhase();
      if (phase !== "debut" && phase !== "fin") return res.status(400).json({ error: "Le questionnaire est fermé pour le moment" });
      const answers = Array.isArray(req.body?.answers) ? req.body.answers.map(Number) : [];
      if (answers.length !== 8 || answers.some((n: number) => !Number.isInteger(n) || n < 1 || n > 5)) {
        return res.status(400).json({ error: "Répondez aux 8 affirmations (notes de 1 à 5)" });
      }
      const openText = req.body?.openText ? String(req.body.openText).slice(0, 3000) : null;
      try {
        await sql`INSERT INTO "aws_space_survey_responses" ("user_id", "phase", "answers", "open_text")
          VALUES (${req.spaceUser!.u}, ${phase}, ${JSON.stringify(answers)}, ${openText})`;
      } catch (err: any) {
        if (err?.code === "23505") return res.status(409).json({ error: "Vous avez déjà répondu à ce questionnaire" });
        throw err;
      }
      res.status(201).json({ success: true });
    } catch (e: any) {
      console.error("aws-espace survey:", e);
      res.status(500).json({ error: "Erreur du serveur" });
    }
  });

  app.post("/api/aws-espace/admin/survey/phase", requireSpace(...USER_ROLES), async (req, res) => {
    const phase = String(req.body?.phase || "");
    if (!["debut", "fin", "ferme"].includes(phase)) return res.status(400).json({ error: "Phase invalide" });
    await sql`INSERT INTO "aws_space_settings" ("key", "value") VALUES ('survey_phase', ${phase})
      ON CONFLICT ("key") DO UPDATE SET "value" = ${phase}`;
    res.json({ success: true, phase });
  });

  // Indicateurs : confiance = moyenne des affirmations 2, 4 et 5 d'au moins 4 sur 5
  // (cible 75 % des répondants) ; connaissance = affirmations 6, 7 et 8 (cible 80 %).
  function surveyIndicators(rows: any[]) {
    const parse = (r: any) => JSON.parse(r.answers) as number[];
    const n = rows.length;
    if (n === 0) return { count: 0, confiance: null, connaissance: null };
    let conf = 0, conn = 0;
    for (const r of rows) {
      const a = parse(r);
      if ((a[1] + a[3] + a[4]) / 3 >= 4) conf++;
      if ((a[5] + a[6] + a[7]) / 3 >= 4) conn++;
    }
    return {
      count: n,
      confiance: Math.round((conf / n) * 100),
      connaissance: Math.round((conn / n) * 100),
    };
  }

  app.get("/api/aws-espace/admin/survey/results", requireSpace(...CONTENT_ROLES), async (_req, res) => {
    // Seules les réponses des vrais apprenants comptent dans les indicateurs.
    const rows = await sql`SELECT r.* FROM "aws_space_survey_responses" r
      JOIN "aws_space_users" u ON u."id" = r."user_id"
      WHERE u."role" = 'apprenant' AND u."email" NOT LIKE '%@exemple.td'`;
    const debut = rows.filter((r: any) => r.phase === "debut");
    const fin = rows.filter((r: any) => r.phase === "fin");
    const learners = await sql`SELECT count(*)::int AS n FROM "aws_space_users"
      WHERE "role" = 'apprenant' AND "is_active" = true AND "email" NOT LIKE '%@exemple.td'`;
    res.json({
      phase: await surveyPhase(),
      totalLearners: learners[0]?.n || 0,
      debut: surveyIndicators(debut),
      fin: surveyIndicators(fin),
      targets: { confiance: 75, connaissance: 80 },
    });
  });

  app.get("/api/aws-espace/admin/survey.csv", requireSpace(...USER_ROLES), async (_req, res) => {
    const rows = await sql`SELECT r.*, u."full_name" FROM "aws_space_survey_responses" r
      JOIN "aws_space_users" u ON u."id" = r."user_id"
      WHERE u."role" = 'apprenant' AND u."email" NOT LIKE '%@exemple.td'
      ORDER BY r."phase" ASC, u."full_name" ASC`;
    const esc = (s: any) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const header = ["Apprenant", "Phase", "Q1 cloud", "Q2 services", "Q3 informatique", "Q4 certification",
      "Q5 emploi", "Q6 métiers", "Q7 financement USA", "Q8 programmes USA", "Réponse ouverte", "Date"];
    const lines = rows.map((r: any) => {
      const a = JSON.parse(r.answers);
      return [r.full_name, r.phase === "debut" ? "Début" : "Fin", ...a, r.open_text || "",
        new Date(r.created_at).toISOString().slice(0, 10)].map(esc).join(";");
    });
    const csv = [header.map(esc).join(";"), ...lines].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=questionnaires-aws-restart.csv");
    res.send("﻿" + csv);
  });

  // Export CSV des identifiants initiaux : réservé à l'administrateur.
  app.get("/api/aws-espace/admin/users/credentials.csv", requireSpace("admin"), async (_req, res) => {
    const rows = await sql`SELECT "full_name", "email", "initial_password", "role" FROM "aws_space_users"
      WHERE "initial_password" IS NOT NULL ORDER BY "full_name" ASC`;
    const esc = (s: any) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const csv = ["Nom complet;Email (identifiant);Mot de passe initial;Rôle"]
      .concat(rows.map((r: any) => [r.full_name, r.email, r.initial_password, r.role].map(esc).join(";")))
      .join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=identifiants-aws-restart.csv");
    res.send("﻿" + csv);
  });
}
