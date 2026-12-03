import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { BookOpen, ExternalLink, Pencil, FileText } from "lucide-react";
import { spaceFetch, isTeam } from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

interface Module {
    id: string;
    module_key: string;
    title: string;
    sort_order: number;
    objectives: string | null;
    summary: string | null;
    notes_fr: string | null;
    official_links: string | null;
    progress: number;
}

function parseLinks(raw: string | null): { label: string; url: string }[] {
    if (!raw) return [];
    return raw.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
        const [label, url] = l.includes("|") ? l.split("|").map((p) => p.trim()) : [l, l];
        return { label, url: url || label };
    }).filter((l) => l.url.startsWith("http"));
}

function ModuleEditor({ m, onSaved }: { m: Module; onSaved: () => void }) {
    const { toast } = useToast();
    const [f, setF] = useState({
        objectives: m.objectives || "",
        summary: m.summary || "",
        notesFr: m.notes_fr || "",
        officialLinks: m.official_links || "",
        progress: m.progress,
    });
    const [saving, setSaving] = useState(false);
    const save = async () => {
        setSaving(true);
        try {
            await spaceFetch(`/api/aws-espace/admin/modules/${m.module_key}`, { method: "POST", body: JSON.stringify(f) });
            toast({ title: "Module enregistré" });
            onSaved();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        } finally {
            setSaving(false);
        }
    };
    return (
        <div className="space-y-3">
            <div>
                <label className="text-xs font-semibold">Objectifs</label>
                <Textarea rows={2} value={f.objectives} onChange={(e) => setF({ ...f, objectives: e.target.value })} />
            </div>
            <div>
                <label className="text-xs font-semibold">Résumé</label>
                <Textarea rows={2} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
            </div>
            <div>
                <label className="text-xs font-semibold">Notes et explications en français</label>
                <Textarea rows={8} value={f.notesFr} onChange={(e) => setF({ ...f, notesFr: e.target.value })}
                    placeholder="Les notes rédigées par l'équipe, visibles des apprenants." />
            </div>
            <div>
                <label className="text-xs font-semibold">Liens officiels (un par ligne : Titre|https://...)</label>
                <Textarea rows={3} value={f.officialLinks} onChange={(e) => setF({ ...f, officialLinks: e.target.value })}
                    placeholder={"Module Canvas|https://...\nDocumentation AWS|https://docs.aws.amazon.com"} />
                <p className="text-[11px] text-muted-foreground mt-1">
                    Rappel : ne jamais copier les contenus officiels AWS (supports Canvas, laboratoires, questions d'examen) dans cet espace. Uniquement des liens.
                </p>
            </div>
            <div>
                <label className="text-xs font-semibold">Avancement : {f.progress}%</label>
                <Input type="range" min={0} max={100} step={5} value={f.progress}
                    onChange={(e) => setF({ ...f, progress: Number(e.target.value) })} />
            </div>
            <Button className="w-full font-bold text-white" style={{ backgroundColor: CCT.blue }} onClick={save} disabled={saving}>
                {saving ? "Enregistrement..." : "Enregistrer"}
            </Button>
        </div>
    );
}

export default function AwsEspaceCours() {
    const { user, setUser, checked } = useSpaceAuth();
    const [modules, setModules] = useState<Module[]>([]);
    const [open, setOpen] = useState<string | null>(null);

    const refresh = () => {
        if (!user) return;
        spaceFetch<{ modules: Module[] }>("/api/aws-espace/modules").then((r) => setModules(r.modules)).catch(() => {});
    };
    useEffect(refresh, [user?.id]);

    return (
        <SpaceShell title="Cours" user={user} setUser={setUser}>
            <div className="mb-6">
                <h1 className="font-heading text-2xl font-bold">Parcours et cours</h1>
                <p className="text-sm text-muted-foreground">
                    Les cinq grands blocs du programme AWS re/Start, avec les notes de l'équipe en français.
                    Les cours officiels et les laboratoires restent sur la plateforme Canvas.
                </p>
            </div>

            {!checked ? null : !user ? (
                <LoginCard onLogin={setUser} />
            ) : (
                <div className="space-y-4">
                    {modules.map((m) => {
                        const links = parseLinks(m.official_links);
                        const expanded = open === m.module_key;
                        return (
                            <Card key={m.id}>
                                <CardHeader className="pb-3 cursor-pointer" onClick={() => setOpen(expanded ? null : m.module_key)}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 text-white font-bold" style={{ backgroundColor: CCT.blue }}>
                                            {m.sort_order}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <CardTitle className="text-base leading-snug">{m.title}</CardTitle>
                                            <div className="flex items-center gap-2 mt-1.5">
                                                <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
                                                    <div className="h-full rounded-full" style={{ width: `${m.progress}%`, backgroundColor: m.progress >= 100 ? CCT.green : CCT.orange }} />
                                                </div>
                                                <span className="text-xs font-semibold text-muted-foreground w-9 text-right">{m.progress}%</span>
                                            </div>
                                        </div>
                                        {isTeam(user) && (
                                            <Dialog>
                                                <DialogTrigger asChild>
                                                    <Button size="sm" variant="ghost" onClick={(e) => e.stopPropagation()}>
                                                        <Pencil className="w-4 h-4" />
                                                    </Button>
                                                </DialogTrigger>
                                                <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                                                    <DialogHeader>
                                                        <DialogTitle>Modifier : {m.title}</DialogTitle>
                                                        <DialogDescription className="hidden">Edition du module</DialogDescription>
                                                    </DialogHeader>
                                                    <ModuleEditor m={m} onSaved={refresh} />
                                                </DialogContent>
                                            </Dialog>
                                        )}
                                    </div>
                                </CardHeader>
                                {expanded && (
                                    <CardContent className="space-y-4 border-t pt-4">
                                        {m.objectives && (
                                            <div>
                                                <p className="text-xs font-bold uppercase tracking-wider mb-1" style={{ color: CCT.blue }}>Objectifs</p>
                                                <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.objectives}</p>
                                            </div>
                                        )}
                                        {m.summary && (
                                            <div>
                                                <p className="text-xs font-bold uppercase tracking-wider mb-1" style={{ color: CCT.blue }}>Résumé</p>
                                                <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.summary}</p>
                                            </div>
                                        )}
                                        <div>
                                            <p className="text-xs font-bold uppercase tracking-wider mb-1" style={{ color: CCT.blue }}>Notes de l'équipe (en français)</p>
                                            {m.notes_fr ? (
                                                <div className="text-sm leading-relaxed whitespace-pre-wrap bg-muted/40 rounded-lg border p-3">{m.notes_fr}</div>
                                            ) : (
                                                <p className="text-sm text-muted-foreground">Les notes de ce bloc seront publiées au fur et à mesure des séances.</p>
                                            )}
                                        </div>
                                        {links.length > 0 && (
                                            <div>
                                                <p className="text-xs font-bold uppercase tracking-wider mb-1.5" style={{ color: CCT.blue }}>Ressources officielles</p>
                                                <div className="flex flex-wrap gap-2">
                                                    {links.map((l, i) => (
                                                        <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">
                                                            <Button size="sm" variant="outline">
                                                                <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> {l.label}
                                                            </Button>
                                                        </a>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        <a href={`/aws-restart/espace/ressources?module=${m.module_key}`} className="inline-block">
                                            <Button size="sm" variant="ghost" className="text-xs" style={{ color: CCT.blue }}>
                                                <FileText className="w-3.5 h-3.5 mr-1" /> Voir les fichiers de ce module
                                            </Button>
                                        </a>
                                    </CardContent>
                                )}
                            </Card>
                        );
                    })}
                    {modules.length === 0 && (
                        <p className="text-sm text-muted-foreground flex items-center gap-2"><BookOpen className="w-4 h-4" /> Chargement des modules...</p>
                    )}
                </div>
            )}
        </SpaceShell>
    );
}
