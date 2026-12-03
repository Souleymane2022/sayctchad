import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { HelpCircle, Pin, Plus, Trash2 } from "lucide-react";
import { spaceFetch, isTeam } from "@/lib/awsEspace";
import { SpaceShell, useSpaceAuth, CCT } from "./Shell";

interface FaqEntry { id: string; question: string; answer: string }
interface PinnedQ { id: string; question: string; answer: string | null }

export default function AwsEspaceFaq() {
    const { user, setUser } = useSpaceAuth();
    const { toast } = useToast();
    const [faq, setFaq] = useState<FaqEntry[]>([]);
    const [pinned, setPinned] = useState<PinnedQ[]>([]);
    const [showAdd, setShowAdd] = useState(false);
    const [nq, setNq] = useState("");
    const [na, setNa] = useState("");

    const refresh = () => {
        spaceFetch<{ faq: FaqEntry[]; pinned: PinnedQ[] }>("/api/aws-espace/faq")
            .then((r) => { setFaq(r.faq); setPinned(r.pinned); })
            .catch(() => {});
    };
    useEffect(refresh, [user?.id]);

    const add = async () => {
        try {
            await spaceFetch("/api/aws-espace/admin/faq", { method: "POST", body: JSON.stringify({ question: nq, answer: na }) });
            setNq(""); setNa(""); setShowAdd(false);
            toast({ title: "Entrée ajoutée" });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const remove = async (id: string) => {
        try {
            await spaceFetch(`/api/aws-espace/admin/faq/${id}`, { method: "DELETE" });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    return (
        <SpaceShell title="FAQ" user={user} setUser={setUser}>
            <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
                <div>
                    <h1 className="font-heading text-2xl font-bold">Questions fréquentes</h1>
                    <p className="text-sm text-muted-foreground">Accès à la plateforme, horaires, présence, certification, matériel : les réponses aux questions les plus courantes.</p>
                </div>
                {isTeam(user) && (
                    <Button variant="outline" onClick={() => setShowAdd(!showAdd)}>
                        <Plus className="w-4 h-4 mr-1.5" /> Ajouter une entrée
                    </Button>
                )}
            </div>

            {isTeam(user) && showAdd && (
                <Card className="mb-6 border-2" style={{ borderColor: CCT.lightBlue }}>
                    <CardContent className="pt-4 space-y-3">
                        <Input placeholder="Question" value={nq} onChange={(e) => setNq(e.target.value)} />
                        <Textarea rows={3} placeholder="Réponse" value={na} onChange={(e) => setNa(e.target.value)} />
                        <Button onClick={add} disabled={!nq.trim() || !na.trim()} className="font-bold text-white" style={{ backgroundColor: CCT.blue }}>Publier</Button>
                    </CardContent>
                </Card>
            )}

            <div className="space-y-3">
                {faq.map((f) => (
                    <details key={f.id} className="group bg-white rounded-lg border">
                        <summary className="cursor-pointer list-none px-4 py-3.5 flex items-start justify-between gap-3">
                            <span className="font-semibold text-sm flex items-start gap-2">
                                <HelpCircle className="w-4 h-4 mt-0.5 shrink-0" style={{ color: CCT.blue }} />
                                {f.question}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                                {isTeam(user) && (
                                    <button onClick={(e) => { e.preventDefault(); remove(f.id); }} title="Supprimer" className="p-1 rounded hover:bg-muted">
                                        <Trash2 className="w-3.5 h-3.5 text-destructive" />
                                    </button>
                                )}
                                <span className="text-muted-foreground group-open:rotate-90 transition-transform">›</span>
                            </span>
                        </summary>
                        <p className="px-4 pb-4 pt-0 text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{f.answer}</p>
                    </details>
                ))}
            </div>

            {user && pinned.length > 0 && (
                <>
                    <h2 className="font-heading font-bold mt-8 mb-3 flex items-center gap-2">
                        <Pin className="w-4 h-4" style={{ color: CCT.orange }} /> Questions de la promotion épinglées
                    </h2>
                    <div className="space-y-3">
                        {pinned.map((p) => (
                            <details key={p.id} className="group bg-white rounded-lg border" style={{ borderColor: `${CCT.orange}60` }}>
                                <summary className="cursor-pointer list-none px-4 py-3.5 font-semibold text-sm flex justify-between gap-3">
                                    {p.question}
                                    <span className="text-muted-foreground group-open:rotate-90 transition-transform">›</span>
                                </summary>
                                <p className="px-4 pb-4 text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                                    {p.answer || "Réponse à venir dans le fil Questions et réponses."}
                                </p>
                            </details>
                        ))}
                    </div>
                </>
            )}

            {!user && (
                <p className="text-sm text-muted-foreground mt-8 text-center">
                    Les apprenants connectés voient aussi les questions de la promotion épinglées par l'équipe.
                </p>
            )}
        </SpaceShell>
    );
}
