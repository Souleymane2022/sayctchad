import type { Express, Request, Response, NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { sql } from "./db";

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
