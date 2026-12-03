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
                    </TabsList>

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
