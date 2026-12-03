import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Download, ExternalLink, Trash2, Upload, Search } from "lucide-react";
import { spaceFetch, getToken, isTeam } from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

interface SpaceFile {
    id: string;
    module_key: string | null;
    week_number: number | null;
    title: string;
    category: string;
    file_name: string | null;
    has_file: boolean;
    link_url: string | null;
    uploaded_by: string | null;
    created_at: string;
}

const MODULES: Record<string, string> = {
    fondamentaux: "Fondamentaux",
    programmation: "Programmation",
    "cloud-aws": "Cloud AWS",
    certification: "Certification",
    employabilite: "Employabilité",
};

const CATEGORIES: Record<string, string> = {
    support: "Support de cours",
    fiche: "Fiche de révision",
    exercice: "Exercice",
    enregistrement: "Enregistrement",
    autre: "Autre",
};

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function AwsEspaceRessources() {
    const { user, setUser, checked } = useSpaceAuth();
    const { toast } = useToast();
    const [files, setFiles] = useState<SpaceFile[]>([]);
    const [fModule, setFModule] = useState(() => new URLSearchParams(window.location.search).get("module") || "");
    const [fWeek, setFWeek] = useState("");
    const [q, setQ] = useState("");
    const [showUpload, setShowUpload] = useState(false);
    const [up, setUp] = useState({ title: "", moduleKey: "", weekNumber: "", category: "support", linkUrl: "", fileName: "", fileData: "" });
    const [uploading, setUploading] = useState(false);

    const refresh = () => {
        if (!user) return;
        spaceFetch<{ files: SpaceFile[] }>("/api/aws-espace/files").then((r) => setFiles(r.files)).catch(() => {});
    };
    useEffect(refresh, [user?.id]);

    const filtered = useMemo(() => files.filter((f) => {
        if (fModule && f.module_key !== fModule) return false;
        if (fWeek && String(f.week_number || "") !== fWeek) return false;
        if (q && !normalize(`${f.title} ${f.file_name || ""}`).includes(normalize(q))) return false;
        return true;
    }), [files, fModule, fWeek, q]);

    const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 2.5 * 1024 * 1024) {
            toast({ title: "Fichier trop lourd", description: "2,5 Mo maximum. Pour les gros fichiers (enregistrements), utilisez un lien.", variant: "destructive" });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => setUp((p) => ({ ...p, fileName: file.name, fileData: String(reader.result) }));
        reader.readAsDataURL(file);
    };

    const submitUpload = async () => {
        setUploading(true);
        try {
            await spaceFetch("/api/aws-espace/admin/files", {
                method: "POST",
                body: JSON.stringify({
                    ...up,
                    weekNumber: up.weekNumber ? Number(up.weekNumber) : null,
                    moduleKey: up.moduleKey || null,
                    linkUrl: up.linkUrl || null,
                    fileData: up.fileData || null,
                    fileName: up.fileName || null,
                }),
            });
            toast({ title: "Ressource ajoutée" });
            setUp({ title: "", moduleKey: "", weekNumber: "", category: "support", linkUrl: "", fileName: "", fileData: "" });
            setShowUpload(false);
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        } finally {
            setUploading(false);
        }
    };

    const remove = async (id: string) => {
        try {
            await spaceFetch(`/api/aws-espace/admin/files/${id}`, { method: "DELETE" });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const sel = "flex h-10 rounded-md border border-border bg-white px-3 text-sm";

    return (
        <SpaceShell title="Ressources" user={user} setUser={setUser}>
            <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
                <div>
                    <h1 className="font-heading text-2xl font-bold">Ressources et fichiers</h1>
                    <p className="text-sm text-muted-foreground">Supports, fiches de révision, exercices et enregistrements, classés par module et par semaine.</p>
                </div>
                {isTeam(user) && (
                    <Button className="font-bold text-white" style={{ backgroundColor: CCT.blue }} onClick={() => setShowUpload(!showUpload)}>
                        <Upload className="w-4 h-4 mr-1.5" /> Ajouter une ressource
                    </Button>
                )}
            </div>

            {!checked ? null : !user ? (
                <LoginCard onLogin={setUser} />
            ) : (
                <>
                    {isTeam(user) && showUpload && (
                        <Card className="mb-6 border-2" style={{ borderColor: CCT.lightBlue }}>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">Nouvelle ressource</CardTitle>
                                <CardDescription>
                                    Important : ne jamais publier les contenus officiels AWS (supports Canvas, laboratoires, questions d'examen), protégés par le droit d'auteur. Uniquement nos propres contenus, ou des liens.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-2 gap-3">
                                <div className="col-span-2">
                                    <label className="text-xs font-semibold">Titre</label>
                                    <Input value={up.title} onChange={(e) => setUp({ ...up, title: e.target.value })} placeholder="Ex. : Fiche de révision Linux, semaine 1" />
                                </div>
                                <div>
                                    <label className="text-xs font-semibold">Module</label>
                                    <select className={`${sel} w-full`} value={up.moduleKey} onChange={(e) => setUp({ ...up, moduleKey: e.target.value })}>
                                        <option value="">(aucun)</option>
                                        {Object.entries(MODULES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-semibold">Semaine (1 à 12)</label>
                                    <Input type="number" min={1} max={12} value={up.weekNumber} onChange={(e) => setUp({ ...up, weekNumber: e.target.value })} />
                                </div>
                                <div className="col-span-2">
                                    <label className="text-xs font-semibold">Catégorie</label>
                                    <select className={`${sel} w-full`} value={up.category} onChange={(e) => setUp({ ...up, category: e.target.value })}>
                                        {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                    </select>
                                </div>
                                <div className="col-span-2">
                                    <label className="text-xs font-semibold">Fichier (2,5 Mo max) ou lien</label>
                                    <Input type="file" onChange={onFile} className="mb-2" />
                                    {up.fileName && <p className="text-xs text-muted-foreground mb-2">Fichier prêt : {up.fileName}</p>}
                                    <Input value={up.linkUrl} onChange={(e) => setUp({ ...up, linkUrl: e.target.value })} placeholder="Ou un lien : https:// (Drive, YouTube non répertorié, Canvas...)" />
                                </div>
                                <Button className="col-span-2 font-bold text-white" style={{ backgroundColor: CCT.blue }}
                                    onClick={submitUpload} disabled={uploading || !up.title.trim() || (!up.fileData && !up.linkUrl.trim())}>
                                    {uploading ? "Envoi..." : "Publier la ressource"}
                                </Button>
                            </CardContent>
                        </Card>
                    )}

                    <div className="flex gap-2 flex-wrap mb-5">
                        <div className="relative flex-1 min-w-[160px]">
                            <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                            <Input className="pl-9" placeholder="Rechercher..." value={q} onChange={(e) => setQ(e.target.value)} />
                        </div>
                        <select className={sel} value={fModule} onChange={(e) => setFModule(e.target.value)}>
                            <option value="">Tous les modules</option>
                            {Object.entries(MODULES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <select className={sel} value={fWeek} onChange={(e) => setFWeek(e.target.value)}>
                            <option value="">Toutes les semaines</option>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map((w) => <option key={w} value={String(w)}>Semaine {w}</option>)}
                        </select>
                    </div>

                    {filtered.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-10">
                            {files.length === 0 ? "Les premières ressources seront publiées par l'équipe au fil des séances." : "Aucune ressource ne correspond à ces filtres."}
                        </p>
                    ) : (
                        <div className="space-y-2">
                            {filtered.map((f) => (
                                <Card key={f.id}>
                                    <CardContent className="py-3 px-4 flex items-center justify-between gap-3 flex-wrap">
                                        <div className="min-w-0">
                                            <p className="font-semibold text-sm">{f.title}</p>
                                            <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap mt-0.5">
                                                <Badge variant="outline" className="text-[10px]">{CATEGORIES[f.category] || f.category}</Badge>
                                                {f.module_key && <span>{MODULES[f.module_key] || f.module_key}</span>}
                                                {f.week_number && <span>· Semaine {f.week_number}</span>}
                                                {f.uploaded_by && <span>· {f.uploaded_by}</span>}
                                            </p>
                                        </div>
                                        <div className="flex gap-2 items-center">
                                            {f.has_file && (
                                                <a href={`/api/aws-espace/files/${f.id}/download?token=${encodeURIComponent(getToken() || "")}`}>
                                                    <Button size="sm" variant="outline">
                                                        <Download className="w-3.5 h-3.5 mr-1" /> Télécharger
                                                    </Button>
                                                </a>
                                            )}
                                            {f.link_url && (
                                                <a href={f.link_url} target="_blank" rel="noopener noreferrer">
                                                    <Button size="sm" variant="outline">
                                                        <ExternalLink className="w-3.5 h-3.5 mr-1" /> Ouvrir
                                                    </Button>
                                                </a>
                                            )}
                                            {isTeam(user) && (
                                                <Button size="sm" variant="ghost" onClick={() => remove(f.id)} title="Supprimer">
                                                    <Trash2 className="w-4 h-4 text-destructive" />
                                                </Button>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}
                </>
            )}
        </SpaceShell>
    );
}
