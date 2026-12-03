import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import SEOHead from "@/components/SEOHead";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Lock, LogOut, KeyRound } from "lucide-react";
import {
    type SpaceUser, getToken, getStoredUser, storeAuth, clearAuth, spaceFetch, isTeam,
} from "@/lib/awsEspace";

/** Couleurs Chad Cloud Talent */
export const CCT = {
    blue: "#1D3E8F",
    blue2: "#2B52A3",
    orange: "#F7941D",
    green: "#00A884",
    lightBlue: "#A9C4EA",
    night: "#1D2B5B",
};

export function useSpaceAuth() {
    const [user, setUser] = useState<SpaceUser | null>(getStoredUser());
    const [checked, setChecked] = useState(false);

    useEffect(() => {
        if (!getToken()) { setUser(null); setChecked(true); return; }
        spaceFetch<{ user: SpaceUser }>("/api/aws-espace/me")
            .then((r) => { setUser(r.user); storeAuth(getToken()!, r.user); })
            .catch(() => setUser(null))
            .finally(() => setChecked(true));
    }, []);

    return { user, setUser, checked };
}

export function LoginCard({ onLogin }: { onLogin: (u: SpaceUser) => void }) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const submit = async () => {
        if (!email.trim() || !password) return;
        setLoading(true); setError("");
        try {
            const r = await spaceFetch<{ token: string; user: SpaceUser }>("/api/aws-espace/login", {
                method: "POST",
                body: JSON.stringify({ email: email.trim(), password }),
            });
            storeAuth(r.token, r.user);
            onLogin(r.user);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Card className="max-w-md mx-auto border-2" style={{ borderColor: CCT.lightBlue }}>
            <CardHeader className="text-center pb-3">
                <div className="mx-auto w-12 h-12 rounded-full flex items-center justify-center mb-1" style={{ backgroundColor: `${CCT.blue}15` }}>
                    <Lock className="w-6 h-6" style={{ color: CCT.blue }} />
                </div>
                <CardTitle className="text-lg">Connexion apprenant</CardTitle>
                <CardDescription>Entrez votre email et votre mot de passe.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <Input type="email" inputMode="email" autoComplete="email" placeholder="Votre email"
                    value={email} onChange={(e) => setEmail(e.target.value)} className="h-12" />
                <Input type="password" autoComplete="current-password" placeholder="Mot de passe"
                    value={password} onChange={(e) => setPassword(e.target.value)} className="h-12"
                    onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
                <Button className="w-full h-12 font-bold text-white" style={{ backgroundColor: CCT.blue }}
                    onClick={submit} disabled={loading || !email.trim() || !password}>
                    {loading ? "Connexion..." : "Se connecter"}
                </Button>
                {error && <p className="text-sm text-destructive text-center">{error}</p>}
                <p className="text-xs text-muted-foreground text-center">
                    Mot de passe oublié ? Contactez l'équipe SAYC, un nouveau mot de passe vous sera remis en privé.
                </p>
            </CardContent>
        </Card>
    );
}

function ChangePasswordDialog({ open, onDone }: { open: boolean; onDone: () => void }) {
    const [pw1, setPw1] = useState("");
    const [pw2, setPw2] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const submit = async () => {
        if (pw1.length < 8) { setError("Au moins 8 caractères."); return; }
        if (pw1 !== pw2) { setError("Les deux mots de passe ne correspondent pas."); return; }
        setLoading(true); setError("");
        try {
            await spaceFetch("/api/aws-espace/change-password", {
                method: "POST",
                body: JSON.stringify({ newPassword: pw1 }),
            });
            onDone();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={open}>
            <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><KeyRound className="w-5 h-5" /> Choisissez votre mot de passe</DialogTitle>
                    <DialogDescription>
                        Pour votre sécurité, remplacez le mot de passe initial par un mot de passe personnel (8 caractères minimum).
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <Input type="password" placeholder="Nouveau mot de passe" value={pw1} onChange={(e) => setPw1(e.target.value)} className="h-12" />
                    <Input type="password" placeholder="Confirmez le mot de passe" value={pw2} onChange={(e) => setPw2(e.target.value)} className="h-12" />
                    <Button className="w-full h-12 font-bold text-white" style={{ backgroundColor: CCT.blue }} onClick={submit} disabled={loading}>
                        {loading ? "Enregistrement..." : "Enregistrer"}
                    </Button>
                    {error && <p className="text-sm text-destructive text-center">{error}</p>}
                </div>
            </DialogContent>
        </Dialog>
    );
}

export function SpaceShell({
    title, user, setUser, children,
}: {
    title: string;
    user: SpaceUser | null;
    setUser: (u: SpaceUser | null) => void;
    children: ReactNode;
}) {
    const [location] = useLocation();
    const nav = [
        { href: "/aws-restart/espace", label: "Accueil" },
        { href: "/aws-restart/espace/planning", label: "Planning" },
        { href: "/aws-restart/espace/cours", label: "Cours" },
        { href: "/aws-restart/espace/ressources", label: "Ressources" },
        { href: "/aws-restart/espace/questions", label: "Questions" },
        { href: "/aws-restart/espace/faq", label: "FAQ" },
        ...(isTeam(user) ? [{ href: "/aws-restart/espace/admin", label: "Admin" }] : []),
    ];

    return (
        <div className="min-h-screen" style={{ backgroundColor: "#F4F7FD" }}>
            <SEOHead title={`${title} | AWS re/Start N'Djamena`} description="Espace apprenants du programme Chad Cloud Talent, AWS re/Start N'Djamena." path={location} />

            <div className="text-white" style={{ background: `linear-gradient(120deg, ${CCT.night}, ${CCT.blue})` }}>
                <div className="container mx-auto px-4 py-5 max-w-5xl">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <Link href="/aws-restart/espace">
                            <div className="flex items-center gap-3 cursor-pointer">
                                <div className="bg-white rounded-lg p-1.5">
                                    <img src="/images/chad-cloud-talent-logo.png" alt="Chad Cloud Talent" className="h-10 w-auto object-contain" />
                                </div>
                                <div>
                                    <p className="font-heading font-bold leading-tight">Espace apprenants</p>
                                    <p className="text-xs" style={{ color: CCT.lightBlue }}>AWS re/Start N'Djamena 2026-2027</p>
                                </div>
                            </div>
                        </Link>
                        {user && (
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium hidden sm:inline">{user.displayName}</span>
                                <Button size="sm" variant="outline" className="border-white/40 text-white bg-white/10 hover:bg-white/20"
                                    onClick={() => { clearAuth(); setUser(null); }}>
                                    <LogOut className="w-4 h-4 mr-1" /> Quitter
                                </Button>
                            </div>
                        )}
                    </div>
                    <nav className="flex gap-1 mt-4 -mb-5 overflow-x-auto">
                        {nav.map((n) => {
                            const active = location === n.href;
                            return (
                                <Link key={n.href} href={n.href}>
                                    <span className={`inline-block px-4 py-2.5 rounded-t-lg text-sm font-semibold cursor-pointer whitespace-nowrap ${active ? "" : "text-white/75 hover:text-white"}`}
                                        style={active ? { backgroundColor: "#F4F7FD", color: CCT.blue } : {}}>
                                        {n.label}
                                    </span>
                                </Link>
                            );
                        })}
                    </nav>
                </div>
            </div>

            <main className="container mx-auto px-4 py-8 max-w-5xl">{children}</main>

            <footer className="border-t bg-white">
                <div className="container mx-auto px-4 py-6 max-w-5xl flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-4">
                        <img src="/images/partners/us-embassy-ndjamena.png" alt="Ambassade des États-Unis à N'Djamena" className="h-10 w-auto object-contain" />
                        <img src="/images/partners/aws-restart-logo.png" alt="AWS re/Start" className="h-8 w-auto object-contain" />
                    </div>
                    <p className="text-xs text-muted-foreground max-w-sm">
                        Programme financé par l'Ambassade des États-Unis au Tchad. Les cours officiels se suivent sur la plateforme AWS re/Start (Canvas), cet espace la complète.
                    </p>
                </div>
            </footer>

            {user?.mustChangePassword && (
                <ChangePasswordDialog
                    open={true}
                    onDone={() => setUser({ ...user, mustChangePassword: false })}
                />
            )}
        </div>
    );
}
