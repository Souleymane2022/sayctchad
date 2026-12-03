import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ClipboardCheck, CheckCircle2 } from "lucide-react";
import { spaceFetch } from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

export const SURVEY_STATEMENTS = [
    "Je sais expliquer ce qu'est le cloud computing.",
    "Je me sens capable d'utiliser des services cloud (par exemple AWS).",
    "Je suis à l'aise avec l'informatique (Linux, réseaux, programmation).",
    "J'ai confiance en ma capacité à obtenir une certification internationale.",
    "J'ai confiance en ma capacité à trouver un emploi ou à créer une activité dans le numérique.",
    "Je connais les métiers du cloud et les opportunités qu'ils offrent.",
    "Je sais que ce programme est financé par l'Ambassade des États-Unis.",
    "Je connais les programmes et ressources proposés par les États-Unis aux jeunes Tchadiens.",
];

const SCALE = [
    { v: 1, label: "Pas du tout d'accord" },
    { v: 2, label: "Plutôt pas d'accord" },
    { v: 3, label: "Neutre" },
    { v: 4, label: "Plutôt d'accord" },
    { v: 5, label: "Tout à fait d'accord" },
];

export default function AwsEspaceQuestionnaire() {
    const { user, setUser, checked } = useSpaceAuth();
    const { toast } = useToast();
    const [status, setStatus] = useState<{ phase: string; doneDebut: boolean; doneFin: boolean } | null>(null);
    const [answers, setAnswers] = useState<(number | null)[]>(Array(8).fill(null));
    const [openText, setOpenText] = useState("");
    const [sending, setSending] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    useEffect(() => {
        if (!user) return;
        spaceFetch<{ phase: string; doneDebut: boolean; doneFin: boolean }>("/api/aws-espace/survey/status")
            .then(setStatus).catch(() => {});
    }, [user?.id]);

    const phase = status?.phase;
    const active = phase === "debut" || phase === "fin";
    const alreadyDone = phase === "debut" ? status?.doneDebut : phase === "fin" ? status?.doneFin : false;
    const complete = answers.every((a) => a !== null);

    const submit = async () => {
        setSending(true);
        try {
            await spaceFetch("/api/aws-espace/survey", {
                method: "POST",
                body: JSON.stringify({ answers, openText: openText.trim() || null }),
            });
            setSubmitted(true);
        } catch (e) {
            toast({ title: "Erreur", description: (e as Error).message, variant: "destructive" });
        } finally {
            setSending(false);
        }
    };

    return (
        <SpaceShell title="Questionnaire" user={user} setUser={setUser}>
            <div className="max-w-2xl mx-auto">
                <div className="mb-6 text-center">
                    <h1 className="font-heading text-2xl font-bold flex items-center justify-center gap-2">
                        <ClipboardCheck className="w-6 h-6" style={{ color: CCT.blue }} />
                        Questionnaire {phase === "fin" ? "de fin" : "de début"} de formation
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        5 minutes, anonyme vis-à-vis des autres apprenants. Vos réponses aident l'équipe et nos partenaires à mesurer les progrès de la promotion.
                    </p>
                </div>

                {!checked ? null : !user ? (
                    <LoginCard onLogin={setUser} />
                ) : submitted || alreadyDone ? (
                    <Card className="text-center border-2" style={{ borderColor: CCT.green }}>
                        <CardContent className="pt-8 pb-8">
                            <CheckCircle2 className="w-12 h-12 mx-auto mb-3" style={{ color: CCT.green }} />
                            <p className="font-bold text-lg mb-1">Merci !</p>
                            <p className="text-sm text-muted-foreground">
                                Votre questionnaire {phase === "fin" ? "de fin" : "de début"} de formation est bien enregistré.
                            </p>
                        </CardContent>
                    </Card>
                ) : !active ? (
                    <Card className="text-center">
                        <CardContent className="pt-8 pb-8">
                            <p className="text-sm text-muted-foreground">Le questionnaire est fermé pour le moment. L'équipe annoncera son ouverture.</p>
                        </CardContent>
                    </Card>
                ) : (
                    <div className="space-y-4">
                        {SURVEY_STATEMENTS.map((s, i) => (
                            <Card key={i}>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-sm leading-snug">{i + 1}. {s}</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <div className="flex gap-1.5 flex-wrap">
                                        {SCALE.map(({ v, label }) => {
                                            const selected = answers[i] === v;
                                            return (
                                                <button
                                                    key={v}
                                                    type="button"
                                                    title={label}
                                                    onClick={() => setAnswers((p) => p.map((x, j) => (j === i ? v : x)))}
                                                    className="w-11 h-11 rounded-lg border-2 font-bold text-sm transition-colors"
                                                    style={selected
                                                        ? { backgroundColor: CCT.blue, borderColor: CCT.blue, color: "white" }
                                                        : { borderColor: "#D4DEF0", color: CCT.night, backgroundColor: "white" }}
                                                >
                                                    {v}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <p className="text-[11px] text-muted-foreground mt-1.5">1 = pas du tout d'accord · 5 = tout à fait d'accord</p>
                                </CardContent>
                            </Card>
                        ))}

                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm">
                                    {phase === "fin" ? "Qu'avez-vous retenu ?" : "Qu'attendez-vous de cette formation ?"}
                                </CardTitle>
                                <CardDescription className="text-xs">Réponse libre (facultative)</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Textarea rows={4} value={openText} onChange={(e) => setOpenText(e.target.value)} placeholder="Votre réponse..." />
                            </CardContent>
                        </Card>

                        <Button className="w-full h-13 py-3.5 text-base font-bold text-white" style={{ backgroundColor: CCT.blue }}
                            onClick={submit} disabled={sending || !complete}>
                            {sending ? "Envoi..." : complete ? "Envoyer mes réponses" : `Répondez aux 8 affirmations (${answers.filter((a) => a !== null).length}/8)`}
                        </Button>
                    </div>
                )}
            </div>
        </SpaceShell>
    );
}
