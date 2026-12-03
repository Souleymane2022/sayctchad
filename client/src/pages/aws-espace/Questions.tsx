import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { MessageCircleQuestion, Send, Pin, EyeOff, Eye, CheckCheck } from "lucide-react";
import { spaceFetch } from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

interface Answer { id: string; author: string; role: string; body: string; createdAt: string }
interface Question {
    id: string;
    moduleKey: string | null;
    question: string;
    status: "en_attente" | "repondue" | "resolue";
    pinnedFaq: boolean;
    hidden: boolean;
    createdAt: string;
    anonymous: boolean;
    mine: boolean;
    author: string;
    answers: Answer[];
}

const MODULES: Record<string, string> = {
    fondamentaux: "Fondamentaux",
    programmation: "Programmation",
    "cloud-aws": "Cloud AWS",
    certification: "Certification",
    employabilite: "Employabilité",
};

function StatusBadge({ s }: { s: Question["status"] }) {
    if (s === "resolue") return <Badge style={{ backgroundColor: CCT.green, color: "white" }}>Résolue</Badge>;
    if (s === "repondue") return <Badge style={{ backgroundColor: CCT.blue2, color: "white" }}>Répondue</Badge>;
    return <Badge variant="outline" className="border-amber-500 text-amber-700">En attente</Badge>;
}

export default function AwsEspaceQuestions() {
    const { user, setUser, checked } = useSpaceAuth();
    const { toast } = useToast();
    const [questions, setQuestions] = useState<Question[]>([]);
    const [pendingCount, setPendingCount] = useState(0);
    const [team, setTeam] = useState(false);
    const [text, setText] = useState("");
    const [moduleKey, setModuleKey] = useState("");
    const [anonymous, setAnonymous] = useState(false);
    const [sending, setSending] = useState(false);
    const [replyFor, setReplyFor] = useState<string | null>(null);
    const [replyText, setReplyText] = useState("");

    const refresh = () => {
        if (!user) return;
        spaceFetch<{ questions: Question[]; pendingCount: number; isTeam: boolean }>("/api/aws-espace/questions")
            .then((r) => { setQuestions(r.questions); setPendingCount(r.pendingCount); setTeam(r.isTeam); })
            .catch(() => {});
    };
    useEffect(refresh, [user?.id]);

    const ask = async () => {
        setSending(true);
        try {
            await spaceFetch("/api/aws-espace/questions", {
                method: "POST",
                body: JSON.stringify({ question: text.trim(), moduleKey: moduleKey || null, anonymous }),
            });
            toast({ title: "Question envoyée", description: "L'équipe vous répondra ici." });
            setText(""); setAnonymous(false); setModuleKey("");
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        } finally {
            setSending(false);
        }
    };

    const answer = async (qid: string) => {
        try {
            await spaceFetch(`/api/aws-espace/admin/questions/${qid}/answer`, {
                method: "POST", body: JSON.stringify({ body: replyText.trim() }),
            });
            setReplyFor(null); setReplyText("");
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const moderate = async (qid: string, patch: Record<string, unknown>) => {
        try {
            await spaceFetch(`/api/aws-espace/admin/questions/${qid}/moderate`, { method: "POST", body: JSON.stringify(patch) });
            refresh();
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        }
    };

    const sel = "flex h-10 rounded-md border border-border bg-white px-3 text-sm";

    return (
        <SpaceShell title="Questions" user={user} setUser={setUser}>
            <div className="mb-5">
                <h1 className="font-heading text-2xl font-bold flex items-center gap-2">
                    Questions et réponses
                    {team && pendingCount > 0 && (
                        <Badge style={{ backgroundColor: CCT.orange, color: CCT.night }}>{pendingCount} en attente</Badge>
                    )}
                </h1>
                <p className="text-sm text-muted-foreground">
                    Posez vos questions sur les cours : le formateur, les assistants ou l'équipe y répondent, et tout le monde en profite.
                </p>
            </div>

            {!checked ? null : !user ? (
                <LoginCard onLogin={setUser} />
            ) : (
                <>
                    <Card className="mb-6 border-2" style={{ borderColor: CCT.lightBlue }}>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-base flex items-center gap-2">
                                <MessageCircleQuestion className="w-5 h-5" style={{ color: CCT.blue }} /> Poser une question
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)}
                                placeholder="Votre question... (soyez précis : commande, message d'erreur, notion du cours)" />
                            <div className="flex gap-3 flex-wrap items-center">
                                <select className={sel} value={moduleKey} onChange={(e) => setModuleKey(e.target.value)}>
                                    <option value="">Module (facultatif)</option>
                                    {Object.entries(MODULES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </select>
                                <label className="flex items-center gap-2 text-sm cursor-pointer">
                                    <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
                                    Publier sans afficher mon nom
                                </label>
                            </div>
                            {anonymous && (
                                <p className="text-xs text-muted-foreground">
                                    Votre nom restera masqué pour les autres apprenants. L'équipe d'encadrement le voit, pour pouvoir vous aider.
                                </p>
                            )}
                            <Button onClick={ask} disabled={sending || text.trim().length < 5} className="font-bold text-white" style={{ backgroundColor: CCT.blue }}>
                                <Send className="w-4 h-4 mr-1.5" /> {sending ? "Envoi..." : "Envoyer ma question"}
                            </Button>
                        </CardContent>
                    </Card>

                    <div className="space-y-4">
                        {questions.length === 0 && (
                            <p className="text-sm text-muted-foreground text-center py-8">Aucune question pour le moment. Lancez-vous !</p>
                        )}
                        {questions.map((q) => (
                            <Card key={q.id} className={q.hidden ? "opacity-50 border-dashed" : ""}>
                                <CardContent className="pt-4 pb-4">
                                    <div className="flex items-start justify-between gap-2 flex-wrap mb-1.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-semibold text-sm">{q.author}{q.mine ? " (vous)" : ""}</span>
                                            {q.moduleKey && <Badge variant="outline" className="text-[10px]">{MODULES[q.moduleKey] || q.moduleKey}</Badge>}
                                            {q.anonymous && team && <Badge variant="outline" className="text-[10px] border-purple-400 text-purple-700">Anonyme pour les apprenants</Badge>}
                                            {q.pinnedFaq && <Pin className="w-3.5 h-3.5" style={{ color: CCT.orange }} />}
                                            {q.hidden && <Badge variant="outline" className="text-[10px]">Masquée</Badge>}
                                        </div>
                                        <StatusBadge s={q.status} />
                                    </div>
                                    <p className="text-sm whitespace-pre-wrap">{q.question}</p>
                                    <p className="text-[11px] text-muted-foreground mt-1">{new Date(q.createdAt).toLocaleDateString("fr-FR")}</p>

                                    {q.answers.map((a) => (
                                        <div key={a.id} className="mt-3 ml-3 pl-3 border-l-2 rounded-r-lg py-2 pr-2" style={{ borderColor: CCT.green, backgroundColor: `${CCT.green}08` }}>
                                            <p className="text-xs font-bold" style={{ color: CCT.green }}>
                                                {a.author} · {a.role === "formateur" ? "Formateur" : a.role === "assistant" ? "Assistant" : "Équipe"}
                                            </p>
                                            <p className="text-sm whitespace-pre-wrap mt-0.5">{a.body}</p>
                                        </div>
                                    ))}

                                    {team && (
                                        <div className="mt-3 flex gap-1.5 flex-wrap">
                                            {replyFor === q.id ? (
                                                <div className="w-full space-y-2">
                                                    <Textarea rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Votre réponse..." autoFocus />
                                                    <div className="flex gap-2">
                                                        <Button size="sm" className="text-white" style={{ backgroundColor: CCT.green }} onClick={() => answer(q.id)} disabled={!replyText.trim()}>Répondre</Button>
                                                        <Button size="sm" variant="ghost" onClick={() => { setReplyFor(null); setReplyText(""); }}>Annuler</Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <>
                                                    <Button size="sm" variant="outline" onClick={() => setReplyFor(q.id)}>Répondre</Button>
                                                    {q.status !== "resolue" && (
                                                        <Button size="sm" variant="ghost" onClick={() => moderate(q.id, { status: "resolue" })} title="Marquer résolue">
                                                            <CheckCheck className="w-4 h-4" style={{ color: CCT.green }} />
                                                        </Button>
                                                    )}
                                                    <Button size="sm" variant="ghost" onClick={() => moderate(q.id, { pinnedFaq: !q.pinnedFaq })} title={q.pinnedFaq ? "Retirer de la FAQ" : "Épingler dans la FAQ"}>
                                                        <Pin className="w-4 h-4" style={{ color: q.pinnedFaq ? CCT.orange : undefined }} />
                                                    </Button>
                                                    <Button size="sm" variant="ghost" onClick={() => moderate(q.id, { hidden: !q.hidden })} title={q.hidden ? "Réafficher" : "Masquer"}>
                                                        {q.hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                                    </Button>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </>
            )}
        </SpaceShell>
    );
}
