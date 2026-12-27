import FoundingHardwareEngineer from "./pages/FoundingHardwareEngineer";
import AgreementPreview from "./pages/AgreementPreview";
import { previewEnabled } from "./lib/runtime";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { useEffect, lazy, Suspense } from "react";
const Academy = lazy(() => import("./academy/Academy"));
import Index from "./pages/Index";
import Pricing from "./pages/Pricing";
import PricingCategory from "./pages/PricingCategory";
import PricingProduct from "./pages/PricingProduct";
import HowItWorksPage from "./pages/HowItWorksPage";
import HowItStarted from "./pages/HowItStarted";
import InstallPower from "./pages/InstallPower";
import Policies from "./pages/Policies";
import Terms from "./pages/Terms";
import LearnHub from "./pages/LearnHub";
import Contact from "./pages/Contact";
import ContactPage from "./pages/ContactPage";
import Media from "./pages/Media";
import LearnMore from "./pages/LearnMore";
import SaunaSanFrancisco from "./pages/SaunaSanFrancisco";
import InHomeSaunaSF from "./pages/InHomeSaunaSF";
import InfraredSaunaSF from "./pages/InfraredSaunaSF";
import FinnishSaunaSF from "./pages/FinnishSaunaSF";
import SaunaRentalSF from "./pages/SaunaRentalSF";
import SaunaRentalSanFrancisco from "./pages/SaunaRentalSanFrancisco";
import SaunaRentalOakland from "./pages/SaunaRentalOakland";
import SaunaRentalBerkeley from "./pages/SaunaRentalBerkeley";
import SaunaRentalMarin from "./pages/SaunaRentalMarin";
import SaunaRentalPaloAlto from "./pages/SaunaRentalPaloAlto";
import SaunaRentalMountainView from "./pages/SaunaRentalMountainView";
import ServiceAreas from "./pages/ServiceAreas";
import SaunaDirectory from "./pages/SaunaDirectory";
import SouthEndRowingClub from "./pages/SouthEndRowingClub";
import FitnessSFFillmore from "./pages/FitnessSFFillmore";
import EmailMoreInfo from "./pages/EmailMoreInfo";
import ThankYou from "./pages/ThankYou";
import ReservationPaymentOrScheduleCall from "./pages/ReservationPaymentOrScheduleCall";
import IndoorInfraredLanding from "./pages/IndoorInfraredLanding";
import PrefabSaunaInstallation from "./pages/PrefabSaunaInstallation";
import PrefabSaunaInstallationForm from "./pages/PrefabSaunaInstallationForm";
import ReservationSystem from "./pages/ReservationSystem";
import ReservationConfirmation from "./pages/ReservationConfirmation";
import AdminReservations from "./pages/AdminReservations";
import Accounting from "./pages/Accounting";
import ReservationDashboard from "./pages/ReservationDashboard";
import { ReservationModalProvider } from "@/contexts/ReservationModal";
import NotFound from "./pages/NotFound";
import Care from "./pages/Care";
import ReserveTraditionalLanding from "./pages/ReserveTraditionalLanding";
import ReserveTraditionalLandingPay from "./pages/ReserveTraditionalLandingPay";
import ReserveIndoorInfraredLanding from "./pages/ReserveIndoorInfraredLanding";
import ReserveTraditionalLandingConsult from "./pages/ReserveTraditionalLandingConsult";
import A2PFormReview from "./pages/A2PFormReview";
import TraditionalSaunaSpecs from "./pages/TraditionalSaunaSpecs";
import ChronicPainResources from "./pages/blog/ChronicPainResources";
import SleepIssuesLanding from "./pages/blog/SleepIssuesLanding";
import CustomerOperationsLead from "./pages/CustomerOperationsLead";
import { registerWebMCP } from "@/lib/webmcp";
import { captureUtmParams } from "@/lib/submitLeadToGHL";

const queryClient = new QueryClient();

const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
};


const WebMCPRegistrar = () => {
  useEffect(() => {
    registerWebMCP();
  }, []);
  return null;
};

const UtmCapture = () => {
  const location = useLocation();
  useEffect(() => {
    captureUtmParams();
  }, [location.pathname, location.search]);
  return null;
};

const ScrollToHash = () => {
  const location = useLocation();

  useEffect(() => {
    const hash = location.hash;
    if (!hash || location.pathname === "/learn-certify") return;

    const delays = [200, 1000, 2000, 3500];
    const timeouts = delays.map((delay) =>
      setTimeout(() => {
        const el = document.querySelector(hash);
        if (el) {
          const headerOffset = 80;
          const elementPosition = el.getBoundingClientRect().top;
          const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

          window.scrollTo({
            top: offsetPosition,
            behavior: "smooth",
          });
        }
      }, delay)
    );

    return () => timeouts.forEach(clearTimeout);
  }, [location.pathname, location.hash]);

  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        {previewEnabled && <aside data-preview-banner role="status" className="bg-amber-100 p-3 text-center text-sm text-black">Local preview. History edits stay on this Mac. Live payments, messages and booking integrations are disabled.</aside>}
        <ScrollToTop />
        <ScrollToHash />
        <WebMCPRegistrar />
        <UtmCapture />
        <ReservationModalProvider>
        <Routes>
          <Route path="/preview-disabled" element={<main className="p-10"><h1>Preview only</h1><p>Bookings, payments and submissions are disabled. No data has been sent.</p></main>} />
          <Route path="/" element={<Index />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/pricing/:category" element={<PricingCategory />} />
          <Route path="/pricing/:category/:product" element={<PricingProduct />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/how-it-started" element={<HowItStarted />} />
          <Route path="/install-power" element={<InstallPower />} />
          <Route path="/policies" element={<Policies />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/learn" element={<LearnHub />} />
          <Route path="/learn-certify" element={<Suspense fallback={<main className="p-10">Opening your curriculum…</main>}><Academy /></Suspense>} />
          <Route path="/reserve-your-sauna" element={<Contact />} />
          <Route path="/learn-more" element={<LearnMore />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/media" element={<Media />} />
          <Route path="/sauna-san-francisco" element={<SaunaSanFrancisco />} />
          <Route path="/in-home-sauna-san-francisco" element={<InHomeSaunaSF />} />
          <Route path="/infrared-sauna-san-francisco" element={<InfraredSaunaSF />} />
          <Route path="/finnish-sauna-san-francisco" element={<FinnishSaunaSF />} />
          <Route path="/sauna-rental-sf" element={<SaunaRentalSF />} />
          <Route path="/sauna-rental-san-francisco" element={<SaunaRentalSanFrancisco />} />
          <Route path="/sauna-rental-oakland" element={<SaunaRentalOakland />} />
          <Route path="/sauna-rental-berkeley" element={<SaunaRentalBerkeley />} />
          <Route path="/sauna-rental-marin" element={<SaunaRentalMarin />} />
          <Route path="/sauna-rental-palo-alto" element={<SaunaRentalPaloAlto />} />
          <Route path="/sauna-rental-mountain-view" element={<SaunaRentalMountainView />} />
          <Route path="/service-areas" element={<ServiceAreas />} />
          <Route path="/sauna-directory" element={<SaunaDirectory />} />
          <Route path="/sauna-review/south-end-rowing-club" element={<SouthEndRowingClub />} />
          <Route path="/sauna-review/fitness-sf-fillmore" element={<FitnessSFFillmore />} />
          <Route path="/email-more-info" element={<EmailMoreInfo />} />
          <Route path="/thank-you" element={<ThankYou />} />
          <Route path="/reservation-payment-or-schedule-call" element={<ReservationPaymentOrScheduleCall />} />
          <Route path="/indoor-infrared-sauna-rental" element={<IndoorInfraredLanding />} />
          <Route path="/pre-fab-sauna-installation" element={<PrefabSaunaInstallation />} />
          <Route path="/pre-fab-sauna-installation-form" element={<PrefabSaunaInstallationForm />} />
          <Route path="/reservation-system" element={<ReservationSystem />} />
          <Route path="/reservation-confirmation" element={<ReservationConfirmation />} />
          {previewEnabled && <Route path="/agreement-preview" element={<AgreementPreview />} />}
          <Route path="/admin" element={<AdminReservations />} />
          <Route path="/accounting" element={<Accounting />} />
          <Route path="/reservation/:id" element={<ReservationDashboard />} />
          <Route path="/care" element={<Care />} />
          <Route path="/reserve-traditional-landing" element={<ReserveTraditionalLanding />} />
          <Route path="/reserve-indoor-infrared-landing" element={<ReserveIndoorInfraredLanding />} />
          <Route path="/reserve-traditional-landing-pay" element={<ReserveTraditionalLandingPay />} />
          <Route path="/reserve-traditional-landing-consult" element={<ReserveTraditionalLandingConsult />} />
          <Route path="/a2p-form-review" element={<A2PFormReview />} />
          <Route path="/traditional-sauna-specs" element={<TraditionalSaunaSpecs />} />
          <Route path="/careers/customer-operations-lead" element={<CustomerOperationsLead />} />
          <Route path="/careers/founding-hardware-engineer" element={<FoundingHardwareEngineer />} />
          <Route path="/blog/chronic-pain-resources-sf" element={<ChronicPainResources />} />
          <Route path="/blog/landing/How-to-Fix-All-Your-Sleep-Issues-in-1-Day" element={<SleepIssuesLanding />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </ReservationModalProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
