import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Download, KeyRound, Plus, UserX, UserCheck, Pencil, Trash2, Pin } from "lucide-react";
import {
    type SpaceUser, type SpaceSession, type SpaceAnnouncement,
    spaceFetch, getToken, formatDateFr, isTeam, canManageUsers,
} from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

const ROLE_LABELS: Record<string, string> = {
    apprenant: "Apprenant", assistant: "Assistant", formateur: "Formateur", admin: "Administrateur",
};

function SessionForm({ initial, onSaved }: { initial?: Partial<SpaceSession>; onSaved: () => void }) {
    const { toast } = useToast();
    const [f, setF] = useState({
        id: initial?.id || "",
        weekNumber: initial?.weekNumber || 1,
        sessionDate: initial?.sessionDate || "",
        startTime: initial?.startTime || "09:00",
        endTime: initial?.endTime || "15:00",
        theme: initial?.theme || "",
        mode: initial?.mode || "en_ligne",
        location: initial?.location || "",
        meetLink: initial?.meetLink || "",
        status: initial?.status || "normal",
        note: initial?.note || "",
    });
    const [saving, setSaving] = useState(false);
    const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));

    const save = async () => {
        setSaving(true);
        try {
            await spaceFetch("/api/aws-espace/admin/sessions", { method: "POST", body: JSON.stringify(f) });
            toast({ title: "Séance enregistrée" });
            onSaved();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        } finally {
            setSaving(false);
        }
    };

    const sel = "flex h-10 w-full rounded-md border border-border bg-white px-3 text-sm";
    return (
        <div className="grid grid-cols-2 gap-3">
            <div>
                <label className="text-xs font-semibold">Semaine</label>
                <Input type="number" min={1} max={12} value={f.weekNumber} onChange={(e) => set("weekNumber", Number(e.target.value))} />
            </div>
            <div>
                <label className="text-xs font-semibold">Date</label>
                <Input type="date" value={f.sessionDate} onChange={(e) => set("sessionDate", e.target.value)} />
            </div>
            <div>
                <label className="text-xs font-semibold">Début</label>
                <Input type="time" value={f.startTime} onChange={(e) => set("startTime", e.target.value)} />
            </div>
            <div>
                <label className="text-xs font-semibold">Fin</label>
                <Input type="time" value={f.endTime} onChange={(e) => set("endTime", e.target.value)} />
            </div>
            <div className="col-span-2">
                <label className="text-xs font-semibold">Thème</label>
                <Input value={f.theme} onChange={(e) => set("theme", e.target.value)} placeholder="Ex. : Fondamentaux Linux (2)" />
            </div>
            <div>
                <label className="text-xs font-semibold">Mode</label>
                <select className={sel} value={f.mode} onChange={(e) => set("mode", e.target.value)}>
                    <option value="en_ligne">En ligne</option>
                    <option value="en_salle">En salle</option>
                </select>
            </div>
            <div>
                <label className="text-xs font-semibold">Statut</label>
                <select className={sel} value={f.status} onChange={(e) => set("status", e.target.value)}>
                    <option value="normal">Normal</option>
                    <option value="modifie">Modifié</option>
                    <option value="ferie">Jour férié</option>
                    <option value="annule">Pas de séance</option>
                </select>
            </div>
            <div className="col-span-2">
                <label className="text-xs font-semibold">Lieu (si en salle)</label>
                <Input value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Ex. : American Corner, N'Djamena" />
            </div>
            <div className="col-span-2">
                <label className="text-xs font-semibold">Lien de visioconférence</label>
                <Input value={f.meetLink} onChange={(e) => set("meetLink", e.target.value)} placeholder="https://meet.google.com/..." />
            </div>
            <div className="col-span-2">
                <label className="text-xs font-semibold">Note (visible des apprenants)</label>
                <Input value={f.note} onChange={(e) => set("note", e.target.value)} placeholder="Ex. : horaire avancé à 8h00" />
            </div>
            <Button className="col-span-2 font-bold text-white" style={{ backgroundColor: CCT.blue }} onClick={save} disabled={saving || !f.sessionDate || !f.theme}>
                {saving ? "Enregistrement..." : "Enregistrer la séance"}
            </Button>
        </div>
    );
}

const ATT_OPTIONS = [
    { v: "present", short: "P", label: "Présent", color: "#00A884" },
    { v: "retard", short: "R", label: "Retard", color: "#F7941D" },
    { v: "absent_justifie", short: "AJ", label: "Absent justifié", color: "#2B52A3" },
    { v: "absent", short: "A", label: "Absent", color: "#C62828" },
];

function PresencesTab({ sessions, isAdmin }: { sessions: SpaceSession[]; isAdmin: boolean }) {
    const { toast } = useToast();
    const [sessionId, setSessionId] = useState("");
    const [learners, setLearners] = useState<{ userId: string; fullName: string; status: string | null }[]>([]);
    const [stats, setStats] = useState<{ userId: string; fullName: string; present: number; absent: number; justifie: number; retard: number; rate: number | null; alert: boolean }[]>([]);
    const [globalRate, setGlobalRate] = useState<number | null>(null);

    const past = sessions.filter((s) => s.status !== "ferie" && s.status !== "annule");

    const loadSession = (id: string) => {
        setSessionId(id);
        if (!id) { setLearners([]); return; }
        spaceFetch<{ learners: typeof learners }>(`/api/aws-espace/admin/attendance?sessionId=${encodeURIComponent(id)}`)
            .then((r) => setLearners(r.learners)).catch(() => {});
    };
    const loadStats = () => {
        spaceFetch<{ stats: typeof stats; globalRate: number | null }>("/api/aws-espace/admin/attendance/stats")
            .then((r) => { setStats(r.stats); setGlobalRate(r.globalRate); }).catch(() => {});
    };
    useEffect(loadStats, []);

    const mark = async (userId: string, status: string) => {
        const current = learners.find((l) => l.userId === userId)?.status;
        const next = current === status ? "" : status;
        try {
            await spaceFetch("/api/aws-espace/admin/attendance", {
                method: "POST", body: JSON.stringify({ sessionId, userId, status: next }),
            });
            setLearners((p) => p.map((l) => (l.userId === userId ? { ...l, status: next || null } : l)));
            loadStats();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    return (
        <div className="space-y-5">
            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="text-lg">Saisie des présences</CardTitle>
                    <CardDescription>Choisissez la séance, puis touchez P (présent), R (retard), AJ (absent justifié) ou A (absent) pour chaque apprenant. Touchez à nouveau pour effacer.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <select className="flex h-11 w-full rounded-md border border-border bg-white px-3 text-sm"
                        value={sessionId} onChange={(e) => loadSession(e.target.value)}>
                        <option value="">Choisir une séance...</option>
                        {past.map((s) => (
                            <option key={s.id} value={s.id}>{formatDateFr(s.sessionDate)} : {s.theme}</option>
                        ))}
                    </select>
                    {sessionId && (
                        <div className="space-y-1.5">
                            {learners.map((l) => (
                                <div key={l.userId} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                                    <p className="text-sm font-medium min-w-0 truncate">{l.fullName}</p>
                                    <div className="flex gap-1 shrink-0">
                                        {ATT_OPTIONS.map((o) => {
                                            const sel = l.status === o.v;
                                            return (
                                                <button key={o.v} type="button" title={o.label} onClick={() => mark(l.userId, o.v)}
                                                    className="w-9 h-9 rounded-md border-2 text-xs font-bold transition-colors"
                                                    style={sel
                                                        ? { backgroundColor: o.color, borderColor: o.color, color: "white" }
                                                        : { borderColor: "#D4DEF0", color: "#555", backgroundColor: "white" }}>
                                                    {o.short}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <CardTitle className="text-lg">Taux de présence</CardTitle>
                            <CardDescription>
                                Global : <b>{globalRate === null ? "aucune saisie" : `${globalRate}%`}</b> (présents et retards sur séances saisies).
                                Alerte dès 3 absences non justifiées.
                            </CardDescription>
                        </div>
                        {isAdmin && (
                            <a href={`/api/aws-espace/admin/attendance.csv?token=${encodeURIComponent(getToken() || "")}`} download>
                                <Button variant="outline" size="sm"><Download className="w-4 h-4 mr-1.5" /> Export CSV</Button>
                            </a>
                        )}
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b">
                                    <th className="py-2 pr-3">Apprenant</th>
                                    <th className="py-2 pr-2 text-center">P</th>
                                    <th className="py-2 pr-2 text-center">R</th>
                                    <th className="py-2 pr-2 text-center">AJ</th>
                                    <th className="py-2 pr-2 text-center">A</th>
                                    <th className="py-2 pr-2 text-center">Taux</th>
                                    <th className="py-2"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {stats.map((s) => (
                                    <tr key={s.userId} className="border-b last:border-0">
                                        <td className="py-2 pr-3 font-medium whitespace-nowrap">{s.fullName}</td>
                                        <td className="py-2 pr-2 text-center">{s.present}</td>
                                        <td className="py-2 pr-2 text-center">{s.retard}</td>
                                        <td className="py-2 pr-2 text-center">{s.justifie}</td>
                                        <td className="py-2 pr-2 text-center">{s.absent}</td>
                                        <td className="py-2 pr-2 text-center font-semibold">{s.rate === null ? "" : `${s.rate}%`}</td>
                                        <td className="py-2">
                                            {s.alert && <Badge variant="outline" className="border-red-500 text-red-700 text-[10px]">⚠ 3+ absences</Badge>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function QuestionnairesTab({ isAdmin }: { isAdmin: boolean }) {
    const { toast } = useToast();
    const [data, setData] = useState<{
        phase: string;
        totalLearners: number;
        debut: { count: number; confiance: number | null; connaissance: number | null };
        fin: { count: number; confiance: number | null; connaissance: number | null };
        targets: { confiance: number; connaissance: number };
    } | null>(null);

    const refresh = () => {
        spaceFetch<NonNullable<typeof data>>("/api/aws-espace/admin/survey/results").then(setData).catch(() => {});
    };
    useEffect(refresh, []);

    const setPhase = async (phase: string) => {
        try {
            await spaceFetch("/api/aws-espace/admin/survey/phase", { method: "POST", body: JSON.stringify({ phase }) });
            toast({ title: phase === "ferme" ? "Questionnaire fermé" : `Questionnaire ${phase === "debut" ? "de début" : "de fin"} ouvert` });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const indicateur = (label: string, value: number | null, target: number) => (
        <div className="rounded-lg border p-3 text-center">
            <p className="text-2xl font-bold" style={{ color: value !== null && value >= target ? "#00A884" : value !== null ? "#C62828" : undefined }}>
                {value === null ? "..." : `${value}%`}
            </p>
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground leading-tight">{label}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">cible {target}%</p>
        </div>
    );

    const ecart = (a: number | null, b: number | null) =>
        a === null || b === null ? "en attente des deux phases" : `${b - a >= 0 ? "+" : ""}${b - a} points`;

    return (
        <div className="space-y-5">
            {isAdmin && (
                <Card>
                    <CardHeader className="pb-3">
                        <CardTitle className="text-lg">Phase active : {data?.phase === "fin" ? "questionnaire de fin" : data?.phase === "ferme" ? "fermé" : "questionnaire de début"}</CardTitle>
                        <CardDescription>Les apprenants voient le questionnaire ouvert sur leur accueil. Ouvrez celui de fin pendant la dernière semaine.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex gap-2 flex-wrap">
                        <Button size="sm" variant={data?.phase === "debut" ? "default" : "outline"} onClick={() => setPhase("debut")}>Ouvrir le début</Button>
                        <Button size="sm" variant={data?.phase === "fin" ? "default" : "outline"} onClick={() => setPhase("fin")}>Ouvrir la fin</Button>
                        <Button size="sm" variant={data?.phase === "ferme" ? "default" : "outline"} onClick={() => setPhase("ferme")}>Fermer</Button>
                    </CardContent>
                </Card>
            )}

            {(["debut", "fin"] as const).map((ph) => {
                const d = data?.[ph];
                return (
                    <Card key={ph}>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-lg">Questionnaire {ph === "debut" ? "de début" : "de fin"}</CardTitle>
                            <CardDescription>{d ? `${d.count} réponse(s) sur ${data?.totalLearners || 0} apprenants` : "Chargement..."}</CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-2 gap-3">
                            {indicateur("Confiance (aff. 2, 4, 5)", d?.confiance ?? null, data?.targets.confiance || 75)}
                            {indicateur("Connaissance (aff. 6, 7, 8)", d?.connaissance ?? null, data?.targets.connaissance || 80)}
                        </CardContent>
                    </Card>
                );
            })}

            <Card>
                <CardContent className="pt-5 pb-5 flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-sm">
                        <p className="font-semibold">Évolution début vers fin</p>
                        <p className="text-muted-foreground">
                            Confiance : {ecart(data?.debut.confiance ?? null, data?.fin.confiance ?? null)} ·
                            Connaissance : {ecart(data?.debut.connaissance ?? null, data?.fin.connaissance ?? null)}
                        </p>
                    </div>
                    {isAdmin && (
                        <a href={`/api/aws-espace/admin/survey.csv?token=${encodeURIComponent(getToken() || "")}`} download>
                            <Button variant="outline" size="sm"><Download className="w-4 h-4 mr-1.5" /> Export CSV (rapport Ambassade)</Button>
                        </a>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

export default function AwsEspaceAdmin() {
    const { user, setUser, checked } = useSpaceAuth();
    const { toast } = useToast();
    const [users, setUsers] = useState<SpaceUser[]>([]);
    const [sessions, setSessions] = useState<SpaceSession[]>([]);
    const [annonces, setAnnonces] = useState<SpaceAnnouncement[]>([]);
    const [bulk, setBulk] = useState("");
    const [annTitle, setAnnTitle] = useState("");
    const [annBody, setAnnBody] = useState("");
    const [annPinned, setAnnPinned] = useState(false);
    const [editSession, setEditSession] = useState<SpaceSession | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);

    const refresh = () => {
        if (!user || !isTeam(user)) return;
        spaceFetch<{ sessions: SpaceSession[] }>("/api/aws-espace/planning").then((r) => setSessions(r.sessions)).catch(() => {});
        spaceFetch<{ announcements: SpaceAnnouncement[] }>("/api/aws-espace/annonces").then((r) => setAnnonces(r.announcements)).catch(() => {});
        if (canManageUsers(user)) {
            spaceFetch<{ users: SpaceUser[] }>("/api/aws-espace/admin/users").then((r) => setUsers(r.users)).catch(() => {});
        }
    };
    useEffect(refresh, [user?.id]);

    if (checked && user && !isTeam(user)) {
        return (
            <SpaceShell title="Administration" user={user} setUser={setUser}>
                <Card className="max-w-md mx-auto text-center">
                    <CardContent className="pt-8 pb-8">
                        <p className="font-semibold mb-1">Accès réservé à l'équipe</p>
                        <p className="text-sm text-muted-foreground">Cette page est réservée au formateur, aux assistants et aux administrateurs.</p>
                    </CardContent>
                </Card>
            </SpaceShell>
        );
    }

    const importBulk = async () => {
        const lines = bulk.split("\n").map((l) => l.trim()).filter(Boolean);
        const list = lines.map((l) => {
            const [email, fullName, role] = l.split(";").map((p) => p.trim());
            return { email, fullName, role: role || "apprenant" };
        });
        if (list.length === 0) return;
        try {
            const r = await spaceFetch<{ created: SpaceUser[]; errors: { email: string; error: string }[] }>(
                "/api/aws-espace/admin/users", { method: "POST", body: JSON.stringify({ users: list }) });
            toast({
                title: `${r.created.length} compte(s) créé(s)`,
                description: r.errors.length ? `Erreurs : ${r.errors.map((e) => `${e.email} (${e.error})`).join(", ")}` : undefined,
                variant: r.errors.length ? "destructive" : undefined,
            });
            setBulk("");
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const resetPassword = async (u: SpaceUser) => {
        try {
            const r = await spaceFetch<{ user: SpaceUser }>(`/api/aws-espace/admin/users/${u.id}/reset-password`, { method: "POST" });
            toast({
                title: `Nouveau mot de passe pour ${u.displayName}`,
                description: `${r.user.initialPassword} (à transmettre en privé, jamais dans le groupe)`,
            });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const toggleActive = async (u: SpaceUser) => {
        try {
            await spaceFetch(`/api/aws-espace/admin/users/${u.id}/toggle-active`, { method: "POST" });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const publishAnnonce = async () => {
        try {
            await spaceFetch("/api/aws-espace/admin/annonces", {
                method: "POST",
                body: JSON.stringify({ title: annTitle, body: annBody, pinned: annPinned }),
            });
            setAnnTitle(""); setAnnBody(""); setAnnPinned(false);
            toast({ title: "Annonce publiée" });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const deleteAnnonce = async (id: string) => {
        try {
            await spaceFetch(`/api/aws-espace/admin/annonces/${id}`, { method: "DELETE" });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    return (
        <SpaceShell title="Administration" user={user} setUser={setUser}>
            {!checked ? null : !user ? (
                <LoginCard onLogin={setUser} />
            ) : (
                <Tabs defaultValue={canManageUsers(user) ? "apprenants" : "planning"}>
                    <TabsList className="mb-4 flex-wrap h-auto">
                        {canManageUsers(user) && <TabsTrigger value="apprenants">Apprenants</TabsTrigger>}
                        <TabsTrigger value="planning">Planning</TabsTrigger>
                        <TabsTrigger value="annonces">Annonces</TabsTrigger>
                        <TabsTrigger value="presences">Présences</TabsTrigger>
                        <TabsTrigger value="questionnaires">Questionnaires</TabsTrigger>
                    </TabsList>

                    <TabsContent value="presences">
                        <PresencesTab sessions={sessions} isAdmin={canManageUsers(user)} />
                    </TabsContent>

                    <TabsContent value="questionnaires">
                        <QuestionnairesTab isAdmin={canManageUsers(user)} />
                    </TabsContent>

                    {canManageUsers(user) && (
                        <TabsContent value="apprenants" className="space-y-5">
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-lg">Ajouter des comptes</CardTitle>
                                    <CardDescription>
                                        Une ligne par personne, au format : email;Nom complet;rôle (rôle facultatif : apprenant, assistant{user.role === "admin" ? ", formateur, admin" : ""}).
                                        Un mot de passe initial est généré pour chacun, à transmettre individuellement, jamais dans le groupe WhatsApp.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                    <Textarea rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)}
                                        placeholder={"exemple@gmail.com;MAHAMAT Ali\nexemple2@gmail.com;DJIMET Sarah;assistant"} />
                                    <div className="flex gap-2 flex-wrap">
                                        <Button onClick={importBulk} disabled={!bulk.trim()} className="font-bold text-white" style={{ backgroundColor: CCT.blue }}>
                                            <Plus className="w-4 h-4 mr-1.5" /> Créer les comptes
                                        </Button>
                                        {user.role === "admin" && (
                                            <a href={`/api/aws-espace/admin/users/credentials.csv?token=${encodeURIComponent(getToken() || "")}`} download>
                                                <Button variant="outline">
                                                    <Download className="w-4 h-4 mr-1.5" /> Export CSV des identifiants initiaux
                                                </Button>
                                            </a>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-lg">Comptes ({users.length})</CardTitle>
                                    <CardDescription>Le mot de passe initial disparaît dès que la personne l'a remplacé par le sien.</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm">
                                            <thead>
                                                <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b">
                                                    <th className="py-2 pr-3">Nom</th>
                                                    <th className="py-2 pr-3">Email</th>
                                                    <th className="py-2 pr-3">Rôle</th>
                                                    <th className="py-2 pr-3">Mot de passe initial</th>
                                                    <th className="py-2">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {users.map((u) => (
                                                    <tr key={u.id} className={`border-b last:border-0 ${!u.isActive ? "opacity-50" : ""}`}>
                                                        <td className="py-2 pr-3 font-medium whitespace-nowrap">{u.fullName}</td>
                                                        <td className="py-2 pr-3 break-all">{u.email}</td>
                                                        <td className="py-2 pr-3"><Badge variant="outline">{ROLE_LABELS[u.role] || u.role}</Badge></td>
                                                        <td className="py-2 pr-3 font-mono text-xs">{u.initialPassword || (u.mustChangePassword ? "" : "défini par la personne")}</td>
                                                        <td className="py-2">
                                                            <div className="flex gap-1">
                                                                <Button size="sm" variant="ghost" title="Réinitialiser le mot de passe" onClick={() => resetPassword(u)}>
                                                                    <KeyRound className="w-4 h-4" />
                                                                </Button>
                                                                {u.id !== user.id && (
                                                                    <Button size="sm" variant="ghost" title={u.isActive ? "Désactiver" : "Réactiver"} onClick={() => toggleActive(u)}>
                                                                        {u.isActive ? <UserX className="w-4 h-4 text-destructive" /> : <UserCheck className="w-4 h-4 text-green-600" />}
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </CardContent>
                            </Card>
                        </TabsContent>
                    )}

                    <TabsContent value="planning" className="space-y-5">
                        <div className="flex justify-end">
                            <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) setEditSession(null); }}>
                                <DialogTrigger asChild>
                                    <Button className="font-bold text-white" style={{ backgroundColor: CCT.blue }}>
                                        <Plus className="w-4 h-4 mr-1.5" /> Ajouter une séance
                                    </Button>
                                </DialogTrigger>
                                <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                                    <DialogHeader>
                                        <DialogTitle>{editSession ? "Modifier la séance" : "Nouvelle séance"}</DialogTitle>
                                        <DialogDescription className="hidden">Formulaire de séance</DialogDescription>
                                    </DialogHeader>
                                    <SessionForm
                                        key={editSession?.id || "new"}
                                        initial={editSession || undefined}
                                        onSaved={() => { setDialogOpen(false); setEditSession(null); refresh(); }}
                                    />
                                </DialogContent>
                            </Dialog>
                        </div>
                        <Card>
                            <CardContent className="pt-4">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b">
                                                <th className="py-2 pr-3">Sem.</th>
                                                <th className="py-2 pr-3">Date</th>
                                                <th className="py-2 pr-3">Horaires</th>
                                                <th className="py-2 pr-3">Thème</th>
                                                <th className="py-2 pr-3">Mode</th>
                                                <th className="py-2 pr-3">Statut</th>
                                                <th className="py-2">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sessions.map((s) => (
                                                <tr key={s.id} className="border-b last:border-0">
                                                    <td className="py-2 pr-3">{s.weekNumber}</td>
                                                    <td className="py-2 pr-3 capitalize whitespace-nowrap">{formatDateFr(s.sessionDate)}</td>
                                                    <td className="py-2 pr-3 whitespace-nowrap">{s.startTime} à {s.endTime}</td>
                                                    <td className="py-2 pr-3">{s.theme}</td>
                                                    <td className="py-2 pr-3 whitespace-nowrap">{s.mode === "en_salle" ? `Salle : ${s.location || "?"}` : "En ligne"}</td>
                                                    <td className="py-2 pr-3">{s.status !== "normal" && <Badge variant="outline">{s.status === "modifie" ? "Modifié" : s.status === "ferie" ? "Férié" : "Pas de séance"}</Badge>}</td>
                                                    <td className="py-2">
                                                        <Button size="sm" variant="ghost" onClick={() => { setEditSession(s); setDialogOpen(true); }}>
                                                            <Pencil className="w-4 h-4" />
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="annonces" className="space-y-5">
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-lg">Publier une annonce</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <Input placeholder="Titre" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} />
                                <Textarea rows={3} placeholder="Contenu de l'annonce" value={annBody} onChange={(e) => setAnnBody(e.target.value)} />
                                <label className="flex items-center gap-2 text-sm cursor-pointer">
                                    <input type="checkbox" checked={annPinned} onChange={(e) => setAnnPinned(e.target.checked)} />
                                    Épingler en haut de l'accueil
                                </label>
                                <Button onClick={publishAnnonce} disabled={!annTitle.trim() || !annBody.trim()} className="font-bold text-white" style={{ backgroundColor: CCT.blue }}>
                                    Publier
                                </Button>
                            </CardContent>
                        </Card>
                        <div className="space-y-3">
                            {annonces.map((a) => (
                                <Card key={a.id}>
                                    <CardContent className="py-3 px-4 flex items-start justify-between gap-3">
                                        <div>
                                            <p className="font-semibold text-sm flex items-center gap-1.5">
                                                {a.pinned && <Pin className="w-3.5 h-3.5" style={{ color: CCT.orange }} />}
                                                {a.title}
                                            </p>
                                            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{a.body}</p>
                                            <p className="text-[11px] text-muted-foreground mt-1">{a.author} · {new Date(a.created_at).toLocaleDateString("fr-FR")}</p>
                                        </div>
                                        <Button size="sm" variant="ghost" onClick={() => deleteAnnonce(a.id)} title="Supprimer">
                                            <Trash2 className="w-4 h-4 text-destructive" />
                                        </Button>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </TabsContent>
                </Tabs>
            )}
        </SpaceShell>
    );
}
