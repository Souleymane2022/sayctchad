// Espace apprenants AWS re/Start : jeton et appels API partagés.

export interface SpaceUser {
    id: string;
    email: string;
    fullName: string;
    displayName: string;
    role: "apprenant" | "assistant" | "formateur" | "admin";
    mustChangePassword: boolean;
    isActive: boolean;
    initialPassword?: string | null;
    lastLogin?: string | null;
}

export interface SpaceSession {
    id: string;
    weekNumber: number;
    sessionDate: string;
    startTime: string;
    endTime: string;
    theme: string;
    moduleKey: string | null;
    mode: "en_ligne" | "en_salle";
    location: string | null;
    status: "normal" | "modifie" | "ferie" | "annule";
    note: string | null;
    updatedAt: string;
    meetLink?: string | null;
}

export interface SpaceAnnouncement {
    id: string;
    title: string;
    body: string;
    pinned: boolean;
    author: string | null;
    created_at: string;
}

const TOKEN_KEY = "aws_espace_token";
const USER_KEY = "aws_espace_user";

export const getToken = (): string | null => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};

export const getStoredUser = (): SpaceUser | null => {
    try {
        const raw = localStorage.getItem(USER_KEY);
        return raw ? (JSON.parse(raw) as SpaceUser) : null;
    } catch { return null; }
};

export const storeAuth = (token: string, user: SpaceUser) => {
    try {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch { /* stockage indisponible : la session ne sera pas retenue */ }
};

export const clearAuth = () => {
    try {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    } catch { /* ignore */ }
};

export async function spaceFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = getToken();
    const res = await fetch(path, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(options.headers || {}),
        },
    });
    const text = await res.text();
    let body: any = {};
    try { body = text ? JSON.parse(text) : {}; } catch { /* réponse non JSON */ }
    if (!res.ok) {
        if (res.status === 401) clearAuth();
        throw new Error(body.error || `Erreur ${res.status}`);
    }
    return body as T;
}

export const isTeam = (u: SpaceUser | null) =>
    !!u && ["assistant", "formateur", "admin"].includes(u.role);

export const canManageUsers = (u: SpaceUser | null) =>
    !!u && ["formateur", "admin"].includes(u.role);

export const DAY_NAMES = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export const MONTH_NAMES = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export function formatDateFr(iso: string): string {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return `${DAY_NAMES[date.getUTCDay()]} ${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

export const STATUS_LABELS: Record<string, string> = {
    normal: "",
    modifie: "Modifié",
    ferie: "Jour férié",
    annule: "Pas de séance",
};
