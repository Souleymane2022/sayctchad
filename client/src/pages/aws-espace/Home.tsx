import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, Video, CalendarDays, Megaphone, Pin, GraduationCap } from "lucide-react";
import {
    type SpaceSession, type SpaceAnnouncement, spaceFetch, formatDateFr, STATUS_LABELS,
} from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

// Adresse de la plateforme officielle AWS re/Start (Canvas) : à remplacer par
// l'adresse exacte communiquée par le formateur pour la cohorte.
const CANVAS_URL = "https://canvas.instructure.com";

export default function AwsEspaceHome() {
    const { user, setUser, checked } = useSpaceAuth();
    const [upcoming, setUpcoming] = useState<SpaceSession[]>([]);
    const [announcements, setAnnouncements] = useState<SpaceAnnouncement[]>([]);

    const [surveyDue, setSurveyDue] = useState<string | null>(null);

    useEffect(() => {
        if (!user) return;
        spaceFetch<{ upcoming: SpaceSession[]; announcements: SpaceAnnouncement[] }>("/api/aws-espace/home")
            .then((r) => { setUpcoming(r.upcoming); setAnnouncements(r.announcements); })
            .catch(() => { /* la page publique reste utilisable */ });
        spaceFetch<{ phase: string; doneDebut: boolean; doneFin: boolean }>("/api/aws-espace/survey/status")
            .then((s) => {
                if (s.phase === "debut" && !s.doneDebut) setSurveyDue("de début");
                else if (s.phase === "fin" && !s.doneFin) setSurveyDue("de fin");
                else setSurveyDue(null);
            })
            .catch(() => {});
    }, [user]);

    const next = upcoming[0];

    return (
        <SpaceShell title="Accueil" user={user} setUser={setUser}>
            {/* Présentation (publique) */}
            <Card className="mb-6 border-0 text-white overflow-hidden" style={{ background: `linear-gradient(120deg, ${CCT.blue}, ${CCT.blue2})` }}>
                <CardContent className="pt-6 pb-6">
                    <h1 className="font-heading text-2xl md:text-3xl font-bold mb-2">Bienvenue dans votre espace de formation</h1>
                    <p className="text-sm md:text-base leading-relaxed" style={{ color: "#E8EFFB" }}>
                        25 apprenants, 12 semaines, 420 heures de formation vers la certification AWS Certified Cloud Practitioner.
                        Formation animée par M. Ngu Helon (AWS Certified Solutions Architect Associate et Developer Associate),
                        financée par l'Ambassade des États-Unis au Tchad, avec l'appui d'Amazon Web Services.
                    </p>
                    <div className="flex flex-wrap gap-3 mt-4">
                        <a href={CANVAS_URL} target="_blank" rel="noopener noreferrer">
                            <Button className="font-bold" style={{ backgroundColor: CCT.orange, color: "#1D2B5B" }}>
                                <GraduationCap className="w-4 h-4 mr-2" /> Plateforme AWS re/Start (Canvas)
                                <ExternalLink className="w-3.5 h-3.5 ml-2" />
                            </Button>
                        </a>
                        <Link href="/aws-restart/espace/planning">
                            <Button variant="outline" className="border-white/50 text-white bg-white/10 hover:bg-white/20">
                                <CalendarDays className="w-4 h-4 mr-2" /> Voir le planning
                            </Button>
                        </Link>
                    </div>
                </CardContent>
            </Card>

            {user && surveyDue && (
                <Link href="/aws-restart/espace/questionnaire">
                    <Card className="mb-6 border-2 cursor-pointer hover-elevate" style={{ borderColor: CCT.orange, backgroundColor: `${CCT.orange}0D` }}>
                        <CardContent className="py-4 flex items-center justify-between gap-3 flex-wrap">
                            <p className="text-sm font-semibold" style={{ color: CCT.night }}>
                                📋 Le questionnaire {surveyDue} de formation vous attend (5 minutes).
                            </p>
                            <Button size="sm" className="font-bold" style={{ backgroundColor: CCT.orange, color: CCT.night }}>
                                Répondre maintenant
                            </Button>
                        </CardContent>
                    </Card>
                </Link>
            )}

            {!checked ? null : !user ? (
                <LoginCard onLogin={setUser} />
            ) : (
                <div className="grid md:grid-cols-2 gap-6">
                    {/* Cette semaine */}
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <CalendarDays className="w-5 h-5" style={{ color: CCT.blue }} /> Cette semaine
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {next?.meetLink && (
                                <a href={next.meetLink} target="_blank" rel="noopener noreferrer" className="block">
                                    <Button className="w-full h-14 text-base font-bold text-white" style={{ backgroundColor: CCT.green }}>
                                        <Video className="w-5 h-5 mr-2" />
                                        Rejoindre la prochaine séance
                                    </Button>
                                </a>
                            )}
                            {upcoming.length === 0 && (
                                <p className="text-sm text-muted-foreground">Aucune séance programmée pour le moment.</p>
                            )}
                            {upcoming.map((s, i) => (
                                <div key={s.id} className={`rounded-lg border p-3 ${i === 0 ? "border-2" : ""}`}
                                    style={i === 0 ? { borderColor: CCT.green, backgroundColor: `${CCT.green}08` } : {}}>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <p className="font-semibold text-sm capitalize">{formatDateFr(s.sessionDate)}</p>
                                        <div className="flex gap-1">
                                            {i === 0 && <Badge style={{ backgroundColor: CCT.green, color: "white" }}>Prochaine</Badge>}
                                            {s.status === "modifie" && <Badge style={{ backgroundColor: CCT.orange, color: CCT.night }}>Modifié</Badge>}
                                        </div>
                                    </div>
                                    <p className="text-sm mt-0.5">{s.theme}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        {s.startTime} à {s.endTime} · {s.mode === "en_salle" ? `En salle : ${s.location || "lieu à préciser"}` : "En ligne"}
                                        {s.note ? ` · ${s.note}` : ""}
                                    </p>
                                </div>
                            ))}
                        </CardContent>
                    </Card>

                    {/* Annonces */}
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Megaphone className="w-5 h-5" style={{ color: CCT.orange }} /> Annonces
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {announcements.length === 0 && (
                                <p className="text-sm text-muted-foreground">Aucune annonce pour le moment.</p>
                            )}
                            {announcements.map((a) => (
                                <div key={a.id} className="rounded-lg border p-3" style={a.pinned ? { borderColor: CCT.orange, backgroundColor: `${CCT.orange}0A` } : {}}>
                                    <p className="font-semibold text-sm flex items-center gap-1.5">
                                        {a.pinned && <Pin className="w-3.5 h-3.5" style={{ color: CCT.orange }} />}
                                        {a.title}
                                    </p>
                                    <p className="text-sm text-muted-foreground whitespace-pre-wrap mt-1">{a.body}</p>
                                    <p className="text-[11px] text-muted-foreground mt-1.5">
                                        {a.author ? `${a.author} · ` : ""}{new Date(a.created_at).toLocaleDateString("fr-FR")}
                                    </p>
                                </div>
                            ))}
                        </CardContent>
                    </Card>

                    {/* Contacts */}
                    <Card className="md:col-span-2">
                        <CardContent className="pt-5 pb-5 text-sm text-muted-foreground">
                            <p className="font-semibold text-foreground mb-1">Besoin d'aide ?</p>
                            <p>
                                Pour toute question (accès, planning, certification), contactez l'équipe SAYC Tchad :
                                sayctchad@gmail.com, ou passez par le groupe WhatsApp de la promotion.
                                En cas de coupure pendant une séance en ligne, reconnectez-vous avec le même lien dès le retour du réseau.
                            </p>
                        </CardContent>
                    </Card>
                </div>
            )}
        </SpaceShell>
    );
}
