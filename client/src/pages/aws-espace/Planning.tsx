import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Video, Download, MapPin, Wifi } from "lucide-react";
import { type SpaceSession, spaceFetch, formatDateFr, STATUS_LABELS } from "@/lib/awsEspace";
import { SpaceShell, LoginCard, useSpaceAuth, CCT } from "./Shell";

function StatusBadge({ s }: { s: SpaceSession }) {
    if (s.status === "ferie") return <Badge variant="outline" className="border-sky-400 text-sky-700">Jour férié</Badge>;
    if (s.status === "annule") return <Badge variant="outline" className="border-gray-400 text-gray-600">Pas de séance</Badge>;
    if (s.status === "modifie") return <Badge style={{ backgroundColor: CCT.orange, color: CCT.night }}>Modifié</Badge>;
    return null;
}

export default function AwsEspacePlanning() {
    const { user, setUser, checked } = useSpaceAuth();
    const [sessions, setSessions] = useState<SpaceSession[]>([]);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        const path = user ? "/api/aws-espace/planning" : "/api/aws-espace/public";
        spaceFetch<{ sessions: SpaceSession[] }>(path)
            .then((r) => setSessions(r.sessions))
            .catch(() => setSessions([]))
            .finally(() => setLoaded(true));
    }, [user]);

    const today = new Date().toISOString().slice(0, 10);
    const next = useMemo(
        () => sessions.find((s) => s.sessionDate >= today && s.status !== "ferie" && s.status !== "annule"),
        [sessions, today],
    );

    const weeks = useMemo(() => {
        const map = new Map<number, SpaceSession[]>();
        for (const s of sessions) {
            if (!map.has(s.weekNumber)) map.set(s.weekNumber, []);
            map.get(s.weekNumber)!.push(s);
        }
        return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
    }, [sessions]);

    return (
        <SpaceShell title="Planning" user={user} setUser={setUser}>
            {/* Prochaine séance : l'essentiel en une seconde sur téléphone */}
            {user && next && (
                <Card className="mb-6 border-2 overflow-hidden" style={{ borderColor: CCT.green }}>
                    <CardContent className="pt-5 pb-5">
                        <p className="text-xs font-bold uppercase tracking-wider mb-1" style={{ color: CCT.green }}>Prochaine séance</p>
                        <p className="font-heading text-xl font-bold capitalize">{formatDateFr(next.sessionDate)}</p>
                        <p className="text-lg font-semibold" style={{ color: CCT.blue }}>{next.startTime} à {next.endTime}</p>
                        <p className="text-sm text-muted-foreground mb-3">{next.theme}</p>
                        {next.mode === "en_ligne" ? (
                            next.meetLink ? (
                                <a href={next.meetLink} target="_blank" rel="noopener noreferrer" className="block">
                                    <Button className="w-full sm:w-auto h-14 px-8 text-base font-bold text-white" style={{ backgroundColor: CCT.green }}>
                                        <Video className="w-5 h-5 mr-2" /> Rejoindre la séance
                                    </Button>
                                </a>
                            ) : (
                                <p className="text-sm text-muted-foreground">Le lien de connexion sera publié ici avant la séance.</p>
                            )
                        ) : (
                            <p className="text-sm font-medium flex items-center gap-1.5">
                                <MapPin className="w-4 h-4" style={{ color: CCT.orange }} /> En salle : {next.location || "lieu à préciser"}
                            </p>
                        )}
                    </CardContent>
                </Card>
            )}

            <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
                <div>
                    <h1 className="font-heading text-2xl font-bold">Planning des 12 semaines</h1>
                    <p className="text-sm text-muted-foreground">
                        Du lundi au vendredi, 9h00 à 15h00 (heure de N'Djamena).
                        {!user && " Connectez-vous pour voir les liens de connexion."}
                    </p>
                </div>
                <a href="/api/aws-espace/planning.ics" download>
                    <Button variant="outline" size="sm">
                        <Download className="w-4 h-4 mr-1.5" /> Ajouter à mon agenda (.ics)
                    </Button>
                </a>
            </div>

            {!loaded ? (
                <p className="text-sm text-muted-foreground">Chargement du planning...</p>
            ) : sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">Le planning sera publié prochainement.</p>
            ) : (
                <div className="space-y-6">
                    {weeks.map(([week, list]) => (
                        <div key={week}>
                            <h2 className="font-heading font-bold mb-2 flex items-center gap-2">
                                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full text-white text-sm font-bold" style={{ backgroundColor: CCT.blue }}>{week}</span>
                                Semaine {week}
                            </h2>

                            {/* Vue liste (mobile) */}
                            <div className="space-y-2 md:hidden">
                                {list.map((s) => (
                                    <Card key={s.id} className={s.status === "ferie" || s.status === "annule" ? "opacity-70" : ""}>
                                        <CardContent className="py-3 px-4">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <p className="font-semibold text-sm capitalize">{formatDateFr(s.sessionDate)}</p>
                                                <StatusBadge s={s} />
                                            </div>
                                            <p className="text-sm mt-0.5">{s.theme}</p>
                                            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                                                {s.status !== "ferie" && s.status !== "annule" && <>{s.startTime} à {s.endTime} · </>}
                                                {s.mode === "en_salle"
                                                    ? <><MapPin className="w-3 h-3" /> {s.location || "lieu à préciser"}</>
                                                    : s.status !== "ferie" && s.status !== "annule" ? <><Wifi className="w-3 h-3" /> En ligne</> : null}
                                            </p>
                                            {s.note && <p className="text-xs mt-1" style={{ color: CCT.orange }}>{s.note}</p>}
                                            {user && s.meetLink && s.mode === "en_ligne" && s.status !== "ferie" && s.status !== "annule" && (
                                                <a href={s.meetLink} target="_blank" rel="noopener noreferrer">
                                                    <Button size="sm" variant="outline" className="mt-2 w-full">
                                                        <Video className="w-3.5 h-3.5 mr-1.5" /> Lien de la séance
                                                    </Button>
                                                </a>
                                            )}
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>

                            {/* Vue tableau (ordinateur) */}
                            <div className="hidden md:block rounded-lg border bg-white overflow-hidden">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="text-left text-xs uppercase tracking-wider text-white" style={{ backgroundColor: CCT.blue2 }}>
                                            <th className="px-4 py-2.5">Date</th>
                                            <th className="px-4 py-2.5">Horaires</th>
                                            <th className="px-4 py-2.5">Thème</th>
                                            <th className="px-4 py-2.5">Mode</th>
                                            <th className="px-4 py-2.5">Statut</th>
                                            {user && <th className="px-4 py-2.5">Lien</th>}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {list.map((s) => (
                                            <tr key={s.id} className={`border-t ${s.status === "ferie" || s.status === "annule" ? "opacity-60" : ""}`}>
                                                <td className="px-4 py-2.5 capitalize font-medium">{formatDateFr(s.sessionDate)}</td>
                                                <td className="px-4 py-2.5">{s.status === "ferie" || s.status === "annule" ? "" : `${s.startTime} à ${s.endTime}`}</td>
                                                <td className="px-4 py-2.5">{s.theme}{s.note ? <span className="block text-xs" style={{ color: CCT.orange }}>{s.note}</span> : null}</td>
                                                <td className="px-4 py-2.5">{s.status === "ferie" || s.status === "annule" ? "" : s.mode === "en_salle" ? `En salle : ${s.location || "à préciser"}` : "En ligne"}</td>
                                                <td className="px-4 py-2.5"><StatusBadge s={s} /></td>
                                                {user && (
                                                    <td className="px-4 py-2.5">
                                                        {s.meetLink && s.mode === "en_ligne" && s.status !== "ferie" && s.status !== "annule" && (
                                                            <a href={s.meetLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline" style={{ color: CCT.green }}>
                                                                <Video className="w-4 h-4" /> Rejoindre
                                                            </a>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {checked && !user && (
                <div className="mt-8">
                    <LoginCard onLogin={setUser} />
                </div>
            )}
        </SpaceShell>
    );
}
