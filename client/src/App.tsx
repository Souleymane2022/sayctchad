import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Home from "@/pages/Home";
import About from "@/pages/About";
import Programs from "@/pages/Programs";
import Trainings from "@/pages/Trainings";
import Events from "@/pages/Events";
import News from "@/pages/News";
import Contact from "@/pages/Contact";
import Join from "@/pages/Join";
import Opportunities from "@/pages/Opportunities";
import ThunderbirdProgram from "@/pages/ThunderbirdProgram";
import ThunderbirdResults from "@/pages/ThunderbirdResults";
import AwsRestartProgram from "@/pages/AwsRestartProgram";
import Admin from "@/pages/Admin";
import MembershipRegistration from "@/pages/MembershipRegistration";
import VerifyMember from "@/pages/VerifyMember";
import ElectionsOverview from "@/pages/ElectionsOverview";
import CandidateApplication from "@/pages/CandidateApplication";
import VotingInterface from "@/pages/VotingInterface";
import NotFound from "@/pages/not-found";
import MembersGallery from "@/pages/MembersGallery";
import ElectionCandidates from "@/pages/ElectionCandidates";
import ElectionPosters from "@/pages/ElectionPosters";
import BrandAssets from "@/pages/BrandAssets";
import VotersAudit from "@/pages/elections/VotersAudit";
import PlanActivites from "@/pages/PlanActivites";
import AwsTracking from "@/pages/AwsTracking";
import AwsSelection from "@/pages/AwsSelection";
import InvestSelection from "@/pages/InvestSelection";
import InvestReadyTchad from "@/pages/InvestReadyTchad";
import AwsEspaceHome from "@/pages/aws-espace/Home";
import AwsEspacePlanning from "@/pages/aws-espace/Planning";
import AwsEspaceAdmin from "@/pages/aws-espace/Admin";
import AwsEspaceCours from "@/pages/aws-espace/Cours";
import AwsEspaceRessources from "@/pages/aws-espace/Ressources";
import AwsEspaceQuestions from "@/pages/aws-espace/Questions";
import AwsEspaceFaq from "@/pages/aws-espace/Faq";
import AwsEspaceQuestionnaire from "@/pages/aws-espace/Questionnaire";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/a-propos" component={About} />
      <Route path="/programmes/thunderbird" component={ThunderbirdProgram} />
      <Route path="/programmes/thunderbird/resultats" component={ThunderbirdResults} />
      <Route path="/programmes/aws-restart" component={AwsRestartProgram} />
      <Route path="/programmes/invest-ready-tchad" component={InvestReadyTchad} />
      <Route path="/aws-suivi" component={AwsTracking} />
      <Route path="/aws-restart/espace" component={AwsEspaceHome} />
      <Route path="/aws-restart/espace/planning" component={AwsEspacePlanning} />
      <Route path="/aws-restart/espace/admin" component={AwsEspaceAdmin} />
      <Route path="/aws-restart/espace/cours" component={AwsEspaceCours} />
      <Route path="/aws-restart/espace/ressources" component={AwsEspaceRessources} />
      <Route path="/aws-restart/espace/questions" component={AwsEspaceQuestions} />
      <Route path="/aws-restart/espace/faq" component={AwsEspaceFaq} />
      <Route path="/aws-restart/espace/questionnaire" component={AwsEspaceQuestionnaire} />
      <Route path="/aws-selection" component={AwsSelection} />
      <Route path="/invest-selection" component={InvestSelection} />
      <Route path="/programmes" component={Programs} />
      <Route path="/opportunites" component={Opportunities} />
      <Route path="/opportunites/:id" component={Opportunities} />
      <Route path="/formations" component={Trainings} />
      <Route path="/formations/:id" component={Trainings} />
      <Route path="/evenements" component={Events} />
      <Route path="/evenements/:id" component={Events} />
      <Route path="/plan-activites" component={PlanActivites} />
      <Route path="/actualites" component={News} />
      <Route path="/contact" component={Contact} />
      <Route path="/rejoindre" component={Join} />
      <Route path="/elections" component={ElectionsOverview} />
      <Route path="/elections/postuler" component={CandidateApplication} />
      <Route path="/elections/candidats" component={ElectionCandidates} />
      <Route path="/elections/posters" component={ElectionPosters} />
      <Route path="/elections/voter" component={VotingInterface} />
      <Route path="/admin" component={Admin} />
      <Route path="/devenir-membre-sayc" component={MembershipRegistration} />
      <Route path="/verify/:membershipId" component={VerifyMember} />
      <Route path="/sayc-membres-galerie" component={MembersGallery} />
      <Route path="/elections/transparence">
        <VotersAudit />
      </Route>
      <Route path="/elections/audit-interne">
        <VotersAudit preview={true} />
      </Route>
      <Route path="/branding" component={BrandAssets} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Suspense fallback={<div className="flex items-center justify-center min-h-screen">Chargement...</div>}>
          <div className="flex flex-col min-h-screen">
            <Header />
            <main className="flex-1">
              <Router />
            </main>
            <Footer />
          </div>
          <Toaster />
        </Suspense>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
