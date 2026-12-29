import { MARCH_INSTALLATION, FAST_INSTALLATION_LABEL, MARCH_INSTALLATION_LABEL, installationOffer, installationLabel, installationOfferError } from "../../../supabase/functions/_shared/installationOffers.ts";
import { signatureNamesMatch } from "../../../supabase/functions/_shared/signatureName.ts";
import { approvedMonthlyRate, RENTAL_RATE_REVISION, limitedRentalFamily, isInfraredRental, currentRentalTier } from "../../../supabase/functions/_shared/currentRentalRates.ts";
import { SERVICE_FEE_POLICY_VERSION } from "../../../supabase/functions/_shared/serviceFeePolicy.ts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, CheckCircle2, ChevronLeft, Download, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { previewEnabled } from '@/lib/runtime';
import {
  SAUNA_TYPES,
  COMMITMENT_MONTHS,
  INSURANCE_MONTHLY,
  SECOND_HEATER_MONTHLY,
  getMonthlyPrice,
  getSaunaTypeInfo,
  getSecurityDeposit,
  getDeliveryFee,
  isSanFranciscoCity,
  formatUSD,
  commitmentLabel,
  getInstallFee,
  ACKNOWLEDGMENTS,
} from "@/lib/contractConfig";
import { upfrontEligible, PREMIUM_MONTHLY, PREMIUM_DESCRIPTION, PREMIUM_BENEFITS, SECOND_HEATER_DESCRIPTION, OPTION_LABELS, unansweredOptions, rentalCommercialTerms, commercialPriceRows } from "@/lib/rentalTerms";
import { RentalSummaryPreview } from "./RentalSummaryPreview";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  token: string;
  onSaved?: () => void;
  previewOnly?: boolean;
  previewBookingVersion?: 1 | 2;
}

type Step = "configure" | "preview" | "sign" | "signed";

type AgreedQuote = {saunaTypeId: string; months: number; monthly: number; installFee: number; variant: string | null};

type PricingOption = { months: number; monthly: number; installFee: number; variant: string | null };

const findOption = (
  options: PricingOption[] | null | undefined,
  months: number,
  variant: string | null,
) =>
  options?.find((o) => o.months === months && (o.variant ?? null) === (variant ?? null)) ??
  options?.find((o) => o.months === months) ??
  null;

interface FormState {
  customer_legal_name: string;
  phone: string;
  email: string;
  installation_address: string;
  installation_city: string;
  sauna_type: string;
  commitment_months: number;
  pricing_variant: string | null;
  insurance_selected: boolean | null;
  second_heater_selected: boolean | null;
  pay_upfront_selected: boolean | null;
  premium_selected: boolean | null;
  preferred_installation_date: string; // YYYY-MM-DD
}

const empty: FormState = {
  customer_legal_name: "",
  phone: "",
  email: "",
  installation_address: "",
  installation_city: "",
  sauna_type: "",
  commitment_months: 6,
  pricing_variant: null,
  insurance_selected: null,
  second_heater_selected: null,
  pay_upfront_selected: null,
  premium_selected: null,
  preferred_installation_date: "",
};

export const RentalAgreementSheet = ({ open, onOpenChange, reservationId, token, onSaved, previewOnly = false, previewBookingVersion = 2 }: Props) => {
  const demo = previewOnly && previewEnabled;
  const [approvedOptions, setApprovedOptions] = useState<unknown>(null);
  const [agreedQuote, setAgreedQuote] = useState<AgreedQuote | null>(null);
  const [policyVersion, setPolicyVersion] = useState(1);
  const [frozenPricing, setFrozenPricing] = useState<Record<string, any> | null>(null);
  const [step, setStep] = useState<Step>("configure");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(empty);
  const [activeVersion, setActiveVersion] = useState<string>("");
  const [contract, setContract] = useState<any>(null);
  const [masterAgreementUrl, setMasterAgreementUrl] = useState<string | null>(null);
  const [signedPdfUrl, setSignedPdfUrl] = useState<string | null>(null);
  const [typedName, setTypedName] = useState("");
  const [acks, setAcks] = useState<Record<string, boolean>>({});
  const [signing, setSigning] = useState(false);
  const [customTerm, setCustomTerm] = useState<{ months: number; monthly: number; installFee: number } | null>(null);
  const [allowedMonths, setAllowedMonths] = useState<number[] | null>(null);
  const [minMonths, setMinMonths] = useState<number | null>(null);
  const [customDeposit, setCustomDeposit] = useState<number | null>(null);
  const [customDeliveryFee, setCustomDeliveryFee] = useState<number | null>(null);
  const [customOptions, setCustomOptions] = useState<
    { months: number; monthly: number; installFee: number; variant: string | null }[] | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = demo ? { data: { reservation: {
        first_name: 'Preview', last_name: 'Customer', email: 'preview@example.invalid',
        install_address: 'Example installation address, San Francisco', sauna_type_id: 'indoor_traditional_standard',
        preferred_install_at: '2027-01-15', rental_pricing_version: previewBookingVersion,
      }, contract: null }, error: null } : await supabase.functions.invoke("contract-api", {
        body: { action: "get", id: reservationId, token },
      });
      if (error) throw error;
      const r = data.reservation;
      const c = data.contract;
      setApprovedOptions(r.owner_approved_pricing_options);
      const version = r.rental_pricing_version ?? 1;
      setPolicyVersion(version);
      setFrozenPricing(r.rental_pricing_snapshot ?? null);
      setActiveVersion(data.active_agreement_version?.version_name ?? "");
      setMasterAgreementUrl(data.master_agreement_url ?? null);
      setContract(c ?? null);
      setAgreedQuote(c?.rental_summary_snapshot?.sauna_type_id ? {
        saunaTypeId: c.rental_summary_snapshot.sauna_type_id, months: c.commitment_months,
        monthly: approvedMonthlyRate(r.owner_approved_pricing_options, c.commitment_months, c.rental_summary_snapshot.sauna_type_id, c.rental_summary_snapshot.pricing_variant ?? null) ?? installationOffer(c.rental_summary_snapshot.sauna_type_id, c.commitment_months, c.rental_summary_snapshot.pricing_variant ?? null)?.monthly ?? currentRentalTier(c.commitment_months, c.rental_summary_snapshot.sauna_type_id)?.monthly ?? c.monthly_price, installFee: installationOffer(c.rental_summary_snapshot.sauna_type_id, c.commitment_months, c.rental_summary_snapshot.pricing_variant ?? null)?.installFee ?? currentRentalTier(c.commitment_months, c.rental_summary_snapshot.sauna_type_id)?.installFee ?? c.rental_summary_snapshot.installation_fee ?? 0,
        variant: c.rental_summary_snapshot.pricing_variant ?? null,
      } : null);
      const hasCustom =
        typeof r.custom_commitment_months === "number" && typeof r.custom_monthly_price === "number";
      const custom = hasCustom
        ? {
            months: r.custom_commitment_months as number,
            monthly: currentRentalTier(r.custom_commitment_months, r.default_sauna_type ?? r.sauna_type_id)?.monthly ?? r.custom_monthly_price as number,
            installFee: currentRentalTier(r.custom_commitment_months, r.default_sauna_type ?? r.sauna_type_id)?.installFee ?? (typeof r.custom_install_fee === "number" ? (r.custom_install_fee as number) : 0),
          }
        : null;
      setCustomTerm(custom);
      const opts = Array.isArray(r.custom_pricing_options)
        ? (r.custom_pricing_options as any[])
            .filter(o => o?.monthly_price != null)
            .map((o) => ({
              months: Number(o?.months),
              monthly: currentRentalTier(Number(o?.months), r.default_sauna_type ?? r.sauna_type_id)?.monthly ?? Number(o?.monthly_price),
              installFee: currentRentalTier(Number(o?.months), r.default_sauna_type ?? r.sauna_type_id)?.installFee ?? Number(o?.install_fee ?? 0),
              variant: typeof o?.variant === "string" && o.variant ? (o.variant as string) : null,
            }))
            .filter((o) => Number.isFinite(o.months) && Number.isFinite(o.monthly))
        : null;
      setCustomOptions(opts?.length ? opts : null);
      setAllowedMonths(
        Array.isArray(r.allowed_commitment_months) && r.allowed_commitment_months.length
          ? (r.allowed_commitment_months as number[])
          : null,
      );
      setMinMonths(typeof r.min_commitment_months === "number" ? r.min_commitment_months : null);
      setCustomDeposit(typeof r.custom_security_deposit === "number" ? r.custom_security_deposit : null);
      setCustomDeliveryFee(typeof r.custom_delivery_fee === "number" ? r.custom_delivery_fee : null);
      // Split any prior "street, city" back into fields where possible.
      const priorAddress: string = c?.installation_address ?? r.install_address ?? "";
      const priorStreet =
        c?.rental_summary_snapshot?.installation_street ??
        (priorAddress.includes(",") ? priorAddress.split(",").slice(0, -1).join(",").trim() : priorAddress);
      const priorCity =
        c?.rental_summary_snapshot?.installation_city ??
        (priorAddress.includes(",") ? priorAddress.split(",").pop()!.trim() : "");
      // Prefill from existing draft when present, otherwise from reservation.
      setForm({
        customer_legal_name: c?.customer_legal_name ?? `${r.first_name} ${r.last_name}`.trim(),
        phone: c?.phone ?? r.phone ?? "",
        email: c?.email ?? r.email ?? "",
        installation_address: priorStreet,
        installation_city: priorCity,
        sauna_type: c?.rental_summary_snapshot?.sauna_type_id ?? r.default_sauna_type ?? r.sauna_type_id ?? "",
        commitment_months: c?.commitment_months ?? custom?.months ?? opts?.[0]?.months ?? r.min_commitment_months ?? 6,
        pricing_variant:
          c?.rental_summary_snapshot?.pricing_variant ?? opts?.[0]?.variant ?? null,
        insurance_selected: c?.rental_summary_snapshot?.commercial_terms?.choices?.insurance_selected ?? (version < 2 ? !!c?.insurance_selected : null),
        second_heater_selected: c?.rental_summary_snapshot?.commercial_terms?.choices?.second_heater_selected ?? (version < 2 ? !!c?.second_heater_selected : null),
        pay_upfront_selected: c?.rental_summary_snapshot?.commercial_terms?.choices?.pay_upfront_selected ?? null,
        premium_selected: c?.rental_summary_snapshot?.commercial_terms?.choices?.premium_selected ?? null,
        preferred_installation_date:
          c?.preferred_installation_date ??
          (r.preferred_install_at ? String(r.preferred_install_at).slice(0, 10) : ""),
      });
      if (c?.status === "Signed") {
        setStep("signed");
        try {
          const { data: urlRes } = await supabase.functions.invoke("contract-api", {
            body: { action: "signed_pdf_url", id: reservationId, token, contract_id: c.id },
          });
          setSignedPdfUrl(urlRes?.url ?? null);
        } catch { /* non-fatal */ }
      } else {
        setStep(c && c.status !== "Replacement Required" && c.rental_summary_snapshot?.rental_rate_revision === RENTAL_RATE_REVISION && (version < 2 || c.rental_summary_snapshot?.commercial_terms?.version === 2) ? "preview" : "configure");
      }
    } catch (e) {
      toast.error((e as Error).message || "Failed to load contract");
    } finally {
      setLoading(false);
    }
  }, [reservationId, token, demo, previewBookingVersion]);

  useEffect(() => { if (open) load(); }, [open, load]);

  useEffect(() => {
    setForm(p => {
      const limited = limitedRentalFamily(p.sauna_type), infrared = isInfraredRental(p.sauna_type);
      const months = limited && ![6,12,24].includes(p.commitment_months) && approvedMonthlyRate(approvedOptions,p.commitment_months,p.sauna_type) === null ? 6 : p.commitment_months;
      if (months === p.commitment_months && (!limited || p.pricing_variant === null) && (!infrared || (p.premium_selected === false && p.second_heater_selected === false))) return p;
      return {...p,commitment_months:months,pricing_variant:limited ? null : p.pricing_variant,...(infrared ? {premium_selected:false,second_heater_selected:false} : {})};
    });
  }, [form.sauna_type, form.commitment_months, form.pricing_variant, form.premium_selected, form.second_heater_selected, approvedOptions]);

  const saunaInfo = useMemo(() => getSaunaTypeInfo(form.sauna_type), [form.sauna_type]);
  const monthlyPrice = useMemo(
    () => {
      const approved = approvedMonthlyRate(approvedOptions, form.commitment_months, form.sauna_type, form.pricing_variant);
      if (approved !== null) return approved;
      const offer = installationOffer(form.sauna_type, form.commitment_months, form.pricing_variant);
      if (offer) return offer.monthly;
      if (agreedQuote?.saunaTypeId === form.sauna_type && agreedQuote.months === form.commitment_months && agreedQuote.variant === form.pricing_variant) return agreedQuote.monthly;
      const opt = findOption(customOptions, form.commitment_months, form.pricing_variant);
      if (opt) return opt.monthly;
      if (customTerm && form.commitment_months === customTerm.months) return customTerm.monthly;
      return form.sauna_type ? getMonthlyPrice(form.sauna_type, form.commitment_months, policyVersion, frozenPricing) : null;
    },
    [form.sauna_type, form.commitment_months, form.pricing_variant, customTerm, customOptions, policyVersion, frozenPricing, agreedQuote, approvedOptions],
  );
  const isSf = useMemo(() => isSanFranciscoCity(form.installation_city), [form.installation_city]);
  const deliveryFee = useMemo(
    () => customDeliveryFee != null
      ? customDeliveryFee
      : isSf
        ? 0
        : getDeliveryFee(form.installation_city),
    [customDeliveryFee, isSf, form.installation_address, form.installation_city],
  );
  const securityDeposit = useMemo(
    () => (form.sauna_type ? getSecurityDeposit(form.sauna_type, customDeposit) : 0),
    [form.sauna_type, customDeposit],
  );

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((p) => ({ ...p, [k]: v, ...(k === "commitment_months" && !upfrontEligible(Number(v)) && p.pay_upfront_selected === true ? { pay_upfront_selected: null } : {}) }));

  const validate = (): string | null => {
    if (form.customer_legal_name.trim().length < 2) return "Please enter your legal name.";
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return "Please enter a valid email.";
    if (form.installation_address.trim().length < 5) return "Please enter your installation address.";
    if (form.installation_city.trim().length < 2) return "Please enter your installation city.";
    if (!saunaInfo) return "Please choose a sauna type.";
    if (policyVersion >= 2 && unansweredOptions(form).length) return `Choose Yes or No for: ${unansweredOptions(form).join(", ")}.`;
    if (form.second_heater_selected && !saunaInfo.allowsSecondHeater) return "A second heater is available only for compatible Traditional saunas.";
    if (!form.preferred_installation_date) return "Please choose a preferred installation date.";
    const offerError = installationOfferError(form.sauna_type, form.commitment_months, form.pricing_variant, form.preferred_installation_date);
    if (offerError) return offerError;
    return null;
  };

  const generate = async () => {
    const err = validate();
    if (err) { toast.error(err); return; }
    setSaving(true);
    try {
      if (demo) {
        const install = installationOffer(form.sauna_type, form.commitment_months, form.pricing_variant)?.installFee ?? getInstallFee(form.sauna_type, form.commitment_months, policyVersion, frozenPricing) ?? 0;
        const commercial = policyVersion >= 2 ? rentalCommercialTerms({ monthly: monthlyPrice!, months: form.commitment_months, choices: form,
          installation: install, delivery: deliveryFee, securityDeposit, insuranceMonthly: INSURANCE_MONTHLY, secondHeaterMonthly: SECOND_HEATER_MONTHLY }) : undefined;
        setContract({ status: 'Draft Created', rental_summary_snapshot: {
          service_fee_policy_version: SERVICE_FEE_POLICY_VERSION, rental_rate_revision: RENTAL_RATE_REVISION, reservation_id: 'preview-only', agreement_version: 'Preview only', customer_legal_name: form.customer_legal_name,
          email: form.email, phone: form.phone, installation_address: `${form.installation_address}, ${form.installation_city}`,
          sauna_type: saunaInfo!.label, pricing_variant: form.pricing_variant, installation_timing: installationLabel(form.sauna_type, form.pricing_variant), placement: saunaInfo!.placement, commitment_months: form.commitment_months,
          monthly_price: monthlyPrice, installation_fee: install, delivery_fee: deliveryFee, security_deposit: securityDeposit,
          insurance_selected: form.insurance_selected, insurance_monthly_price: form.insurance_selected ? INSURANCE_MONTHLY : 0,
          second_heater_selected: form.second_heater_selected, second_heater_monthly_price: form.second_heater_selected ? SECOND_HEATER_MONTHLY : 0,
          stair_elevator_charge: null, preferred_installation_date: form.preferred_installation_date, commercial_terms: commercial,
        } });
        setStep('preview');
        return;
      }
      const { data, error } = await supabase.functions.invoke("contract-api", {
        body: {
          action: "save_draft",
          id: reservationId,
          token,
          customer_legal_name: form.customer_legal_name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          installation_address: form.installation_address.trim(),
          installation_city: form.installation_city.trim(),
          sauna_type: form.sauna_type,
          commitment_months: form.commitment_months,
          pricing_variant: form.pricing_variant,
          insurance_selected: form.insurance_selected,
          second_heater_selected: form.second_heater_selected,
          pay_upfront_selected: form.pay_upfront_selected,
          premium_selected: form.premium_selected,
          preferred_installation_date: form.preferred_installation_date,
        },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      setContract(data.contract);
      if (data.flags?.includes?.("sauna_type_changed_from_reservation")) {
        toast.warning(
          "Sauna type changed from your reservation. Our team will confirm inventory before your installation.",
        );
      } else {
        toast.success("Draft agreement generated");
      }
      setStep("preview");
      onSaved?.();
    } catch (e) {
      toast.error((e as Error).message || "Could not generate the draft");
    } finally {
      setSaving(false);
    }
  };

  const saunaTypeMismatch = form.sauna_type && contract?.rental_summary_snapshot?.flags?.includes?.("sauna_type_changed_from_reservation");

  const sign = async () => {
    if (!contract) return;
    const missing = ACKNOWLEDGMENTS.find((a) => !acks[a.key]);
    if (missing) { toast.error("Please accept all acknowledgments to continue."); return; }
    if (!typedName.trim()) {
      toast.error("Enter your full legal name in the signature field.");
      return;
    }
    if (!signatureNamesMatch(typedName, contract.customer_legal_name)) {
      toast.error(`Please type your full legal name exactly as shown: "${contract.customer_legal_name}".`);
      return;
    }
    setSigning(true);
    try {
      const { data, error } = await supabase.functions.invoke("contract-api", {
        body: {
          action: "sign",
          id: reservationId,
          token,
          contract_id: contract.id,
          typed_legal_name: typedName.trim(),
          acknowledgments: acks,
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      setContract(data.contract);
      setSignedPdfUrl(data.signed_pdf_url ?? null);
      setStep("signed");
      toast.success("Rental Agreement signed");
      onSaved?.();
    } catch (e) {
      toast.error((e as Error).message || "Could not sign the agreement");
    } finally {
      setSigning(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-3xl overflow-y-auto p-0">
        <SheetHeader className="px-5 md:px-8 pt-6 pb-4 border-b border-border sticky top-0 bg-background z-10">
          <SheetTitle className="text-xl md:text-2xl">Configure Your Rental Agreement</SheetTitle>
          <p className="text-sm text-muted-foreground">
            {demo ? 'Preview only — example future booking. Nothing is saved or signed.' : 'Review your details, then generate a draft to preview before signing.'}
          </p>
          {masterAgreementUrl && (
            <a
              href={masterAgreementUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline mt-2 w-fit"
            >
              <ExternalLink size={14} /> View Master Rental Agreement
            </a>
          )}
        </SheetHeader>

        <div className="px-5 md:px-8 py-6 pb-32">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="animate-spin" size={16} /> Loading…
            </div>
          ) : step === "configure" ? (
            <ConfigureStep
              form={form}
              policyVersion={policyVersion}
              frozenPricing={frozenPricing}
              agreedQuote={agreedQuote}
              set={set}
              saunaInfo={saunaInfo}
              monthlyPrice={monthlyPrice}
              deliveryFee={deliveryFee}
              securityDeposit={securityDeposit}
              isSf={isSf}
              activeVersion={activeVersion}
              customTerm={customTerm}
              customOptions={customOptions}
              approvedOptions={approvedOptions}
              minMonths={minMonths}
              allowedMonths={allowedMonths}
            />
          ) : step === "preview" && contract ? (
            <PreviewStep
              contract={contract}
              onEdit={() => setStep("configure")}
              mismatchFlag={!!saunaTypeMismatch}
            />
          ) : step === "sign" && contract ? (
            <SignStep
              contract={contract}
              typedName={typedName}
              setTypedName={setTypedName}
              acks={acks}
              setAcks={setAcks}
              masterAgreementUrl={masterAgreementUrl}
            />
          ) : step === "signed" && contract ? (
            <SignedStep contract={contract} signedPdfUrl={signedPdfUrl} />
          ) : null}
        </div>

        {!loading && (
          <div className="sticky bottom-0 left-0 right-0 bg-background/95 backdrop-blur border-t border-border px-5 md:px-8 py-4 flex items-center justify-between gap-3">
            {step === "configure" ? (
              <>
                <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
                <Button onClick={generate} disabled={saving || (policyVersion >= 2 && unansweredOptions(form).length > 0)}>
                  {saving ? <><Loader2 className="mr-2 animate-spin" size={16} /> Generating…</> : (
                    <><Sparkles className="mr-2" size={16} /> Generate Agreement</>
                  )}
                </Button>
              </>
            ) : step === "preview" ? (
              <>
                <Button variant="ghost" onClick={() => setStep("configure")}>
                  <ChevronLeft className="mr-1" size={16} /> Edit Agreement
                </Button>
                <Button disabled={demo} onClick={() => setStep("sign")}>{demo ? 'Preview only' : 'Continue to Sign'}</Button>
              </>
            ) : step === "sign" ? (
              <>
                <Button variant="ghost" onClick={() => setStep("preview")}>
                  <ChevronLeft className="mr-1" size={16} /> Back to preview
                </Button>
                <Button onClick={sign} disabled={signing}>
                  {signing ? <><Loader2 className="mr-2 animate-spin" size={16} /> Signing…</> : "Sign & Complete"}
                </Button>
              </>
            ) : (
              <Button variant="ghost" className="ml-auto" onClick={() => onOpenChange(false)}>Close</Button>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

// ---------- Configure step ----------
const ConfigureStep = ({
  form, set, saunaInfo, monthlyPrice, deliveryFee, securityDeposit, isSf, activeVersion, customTerm, customOptions, minMonths, allowedMonths, policyVersion, frozenPricing, agreedQuote, approvedOptions,
}: {
  form: FormState;
  agreedQuote: AgreedQuote | null;
  approvedOptions: unknown;
  policyVersion: number;
  frozenPricing: Record<string, any> | null;
  set: <K extends keyof FormState>(k: K, v: FormState[K]) => void;
  saunaInfo: ReturnType<typeof getSaunaTypeInfo>;
  monthlyPrice: number | null;
  deliveryFee: number;
  securityDeposit: number;
  isSf: boolean;
  activeVersion: string;
  customTerm?: { months: number; monthly: number; installFee: number } | null;
  customOptions?: PricingOption[] | null;
  minMonths?: number | null;
  allowedMonths?: number[] | null;
}) => {
  const showSecondHeater = saunaInfo?.allowsSecondHeater ?? false;
  const termOptions = useMemo(() => {
    if (limitedRentalFamily(form.sauna_type)) {
      const approvedMonths = Array.isArray(approvedOptions) ? approvedOptions.filter(o => approvedMonthlyRate(approvedOptions,Number(o?.months),form.sauna_type) !== null).map(o => Number(o.months)) : [];
      const months = [...new Set([6,12,24,...approvedMonths])].sort((a,b)=>a-b);
      return allowedMonths?.length ? months.filter(m=>allowedMonths.includes(m)) : months;
    }
    if (customOptions?.length) {
      return Array.from(new Set(customOptions.map((o) => o.months))).sort((a, b) => a - b);
    }
    const base = [...COMMITMENT_MONTHS].filter(
      (m) =>
        (minMonths ? m >= minMonths : true) &&
        (!form.sauna_type || getMonthlyPrice(form.sauna_type, m, policyVersion, frozenPricing) != null),
    );
    const all = customTerm ? [...base, customTerm.months] : base;
    const unique = Array.from(new Set(all)).sort((a, b) => a - b);
    return allowedMonths?.length ? unique.filter((m) => allowedMonths.includes(m)) : unique;
  }, [customTerm, customOptions, minMonths, allowedMonths, form.sauna_type, policyVersion, frozenPricing, approvedOptions]);
  const variantGroups = useMemo(() => {
    if (saunaInfo?.family === "traditional" && !limitedRentalFamily(form.sauna_type)) {
      const months = [...new Set([...termOptions, 36])].sort((a,b) => a-b);
      return [
        { variant: null, label: FAST_INSTALLATION_LABEL, options: months.map(month => {
          const opt = findOption(customOptions, month, null);
          return {months: month, variant: null, monthly: installationOffer(form.sauna_type, month, null)?.monthly ?? opt?.monthly ?? getMonthlyPrice(form.sauna_type, month, policyVersion, frozenPricing), installFee: installationOffer(form.sauna_type, month, null)?.installFee ?? opt?.installFee ?? getInstallFee(form.sauna_type, month, policyVersion, frozenPricing)};
        }) },
        { variant: MARCH_INSTALLATION, label: MARCH_INSTALLATION_LABEL, options: [12,24].map(month => ({months: month, variant: MARCH_INSTALLATION, ...installationOffer(form.sauna_type, month, MARCH_INSTALLATION)!})) },
      ];
    }
    if (limitedRentalFamily(form.sauna_type) || !customOptions?.length) return null;
    const variants = Array.from(new Set(customOptions.map(o => o.variant ?? null)));
    if (variants.length < 2) return null;
    return variants.map(variant => ({variant, label: variant ?? "Standard", options: customOptions.filter(o => (o.variant ?? null) === variant)}));
  }, [saunaInfo?.family, termOptions, customOptions, form.sauna_type, policyVersion, frozenPricing]);
  const installFee = useMemo(
    () => {
      const offer = installationOffer(form.sauna_type, form.commitment_months, form.pricing_variant);
      if (offer) return offer.installFee;
      if (agreedQuote?.saunaTypeId === form.sauna_type && agreedQuote.months === form.commitment_months && agreedQuote.variant === form.pricing_variant) return agreedQuote.installFee;
      const opt = findOption(customOptions, form.commitment_months, form.pricing_variant);
      if (opt) return opt.installFee;
      return customTerm && form.commitment_months === customTerm.months
        ? customTerm.installFee
        : form.sauna_type
          ? getInstallFee(form.sauna_type, form.commitment_months, policyVersion, frozenPricing)
          : null;
    },
    [form.sauna_type, form.commitment_months, form.pricing_variant, customTerm, customOptions, policyVersion, frozenPricing, agreedQuote],
  );
  return (
    <div className="space-y-8">
      <Section title="Customer information">
        <Field label="Legal name">
          <Input value={form.customer_legal_name} onChange={(e) => set("customer_legal_name", e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <Field label="Installation address">
              <Input
                value={form.installation_address}
                onChange={(e) => set("installation_address", e.target.value)}
                placeholder="Street address"
              />
            </Field>
          </div>
          <Field label="City">
            <Input
              value={form.installation_city}
              onChange={(e) => set("installation_city", e.target.value)}
              placeholder="e.g. San Francisco"
            />
          </Field>
        </div>
        <Field label="Preferred installation date">
          <Input type="date" min={form.pricing_variant === MARCH_INSTALLATION ? "2027-03-21" : undefined} max={form.pricing_variant === MARCH_INSTALLATION ? "2027-03-31" : undefined} value={form.preferred_installation_date} onChange={(e) => set("preferred_installation_date", e.target.value)} />
        </Field>
      </Section>


      <Section title={policyVersion >= 2 ? "Sauna Type" : "Sauna"}>
        {policyVersion < 2 && <Label className="text-xs text-muted-foreground">Sauna type</Label>}
        <div>
          <Select value={form.sauna_type} onValueChange={(v) => {
            set("sauna_type", v);
            const info = getSaunaTypeInfo(v);
            if (info && !info.allowsSecondHeater && form.second_heater_selected === true) set("second_heater_selected", null);
          }}>
            <SelectTrigger aria-label="Sauna type"><SelectValue placeholder="Choose a sauna type" /></SelectTrigger>
            <SelectContent>
              {SAUNA_TYPES.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Section>

      <Section title="Term & pricing">
        <Field label="Initial commitment — After your initial term, continue month-to-month.">
          {variantGroups ? (
            <div className="space-y-4">
              {variantGroups.map((g) => (
                <div key={g.variant ?? "standard"}>
                  <p className="text-sm font-medium mb-2">{g.label}</p>{g.variant === MARCH_INSTALLATION && <p className="mb-2 text-sm text-muted-foreground">March 21–31, 2027 · Incoming V3 batch · Free installation</p>}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    {g.options.map((o) => {
                      const active =
                        form.commitment_months === o.months &&
                        (form.pricing_variant ?? null) === (o.variant ?? null);
                      return (
                        <TermButton
                          key={`${g.variant}-${o.months}`}
                          months={o.months}
                          price={agreedQuote?.saunaTypeId === form.sauna_type && agreedQuote.months === o.months && agreedQuote.variant === o.variant ? agreedQuote.monthly : o.monthly}
                          installFee={agreedQuote?.saunaTypeId === form.sauna_type && agreedQuote.months === o.months && agreedQuote.variant === o.variant ? agreedQuote.installFee : o.installFee}
                          active={active}
                          onClick={() => {
                            set("commitment_months", o.months);
                            set("pricing_variant", o.variant ?? null);
                            if (o.variant === MARCH_INSTALLATION && (form.preferred_installation_date < "2027-03-21" || form.preferred_installation_date > "2027-03-31")) set("preferred_installation_date", "2027-03-21");
                            if (o.variant !== MARCH_INSTALLATION && form.pricing_variant === MARCH_INSTALLATION) set("preferred_installation_date", "");
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {termOptions.map((m) => {
                const standardTier = limitedRentalFamily(form.sauna_type) ? currentRentalTier(m, form.sauna_type) : null;
                const approved = approvedMonthlyRate(approvedOptions, m, form.sauna_type, form.pricing_variant);
                const familyTier = standardTier ? {...standardTier, monthly: approved ?? standardTier.monthly} : null;
                const opt = familyTier ? {monthly: familyTier.monthly,installFee:familyTier.installFee} : findOption(customOptions, m, form.pricing_variant);
                const price =
                  !limitedRentalFamily(form.sauna_type) && agreedQuote?.saunaTypeId === form.sauna_type && agreedQuote.months === m && agreedQuote.variant === form.pricing_variant ? agreedQuote.monthly : opt
                    ? opt.monthly
                    : customTerm && m === customTerm.months
                      ? customTerm.monthly
                      : form.sauna_type
                        ? getMonthlyPrice(form.sauna_type, m, policyVersion, frozenPricing)
                        : null;
                const fee =
                  !limitedRentalFamily(form.sauna_type) && agreedQuote?.saunaTypeId === form.sauna_type && agreedQuote.months === m && agreedQuote.variant === form.pricing_variant ? agreedQuote.installFee : opt
                    ? opt.installFee
                    : customTerm && m === customTerm.months
                      ? customTerm.installFee
                      : form.sauna_type
                        ? getInstallFee(form.sauna_type, m, policyVersion, frozenPricing)
                        : null;
                return (
                  <TermButton
                    key={m}
                    months={m}
                    price={price}
                    installFee={fee}
                    active={form.commitment_months === m}
                    onClick={() => set("commitment_months", m)}
                  />
                );
              })}
            </div>
          )}
        </Field>
        <div className="rounded-md border border-border divide-y divide-border bg-card">
          <PriceRow
            label="Monthly rental"
            value={monthlyPrice != null ? `${formatUSD(monthlyPrice)} / month` : "—"}
          />
        </div>
      </Section>

      {policyVersion >= 2 ? <Section title="Additional Options">
        <p className="text-xs text-muted-foreground" role="status">{unansweredOptions(form).length ? `Choose Yes or No for: ${unansweredOptions(form).join(", ")}.` : "All options answered."}</p>
        {!isInfraredRental(form.sauna_type) && <ToggleRow selected={form.premium_selected} onChange={(v) => set("premium_selected", v)} title="SF Sauna Premium" price={`+${formatUSD(PREMIUM_MONTHLY)} / month`} description={PREMIUM_DESCRIPTION} />}
        {form.premium_selected === true && <div className="text-xs text-muted-foreground space-y-2"><ul className="list-disc pl-5 space-y-1">{PREMIUM_BENEFITS.map(benefit => <li key={benefit}>{benefit}</li>)}</ul><p>Accessories included at no additional charge. No setup fee. Premium continues at $100/month on month-to-month renewals unless canceled under the applicable terms.</p></div>}
        <ToggleRow selected={form.pay_upfront_selected} onChange={(v) => set("pay_upfront_selected", v)} title="Pay Upfront & Save 10%" price="12 or 24 months only" description="Prepay your entire initial rental term and selected add-ons. Save 10% on all eligible charges except installation and the security deposit." yesDisabled={!upfrontEligible(form.commitment_months)} />
        {!isInfraredRental(form.sauna_type) && <ToggleRow selected={form.second_heater_selected} onChange={(v) => set("second_heater_selected", v)} title="Second Heater" price={`${formatUSD(SECOND_HEATER_MONTHLY)} / month`} description={SECOND_HEATER_DESCRIPTION} yesDisabled={!showSecondHeater} />}
        {!showSecondHeater && !isInfraredRental(form.sauna_type) && <p className="text-xs text-muted-foreground">A second heater is not available for this sauna type. Select No to continue.</p>}
        <ToggleRow selected={form.insurance_selected} onChange={(v) => set("insurance_selected", v)} title="Damage Protection" price={`${formatUSD(INSURANCE_MONTHLY)} / month`} description="Coverage applies only to specified natural-event damage and does not cover negligence, misuse, unauthorized modifications, or failure to follow instructions." />
      </Section>
      : <Section title="Optional coverage">
        <LegacyToggleRow selected={!!form.insurance_selected} onChange={v => set("insurance_selected", v)} title="Add Optional Damage Protection" price={`${formatUSD(INSURANCE_MONTHLY)} / month`} description="Coverage applies only to specified natural-event damage and does not cover negligence, misuse, unauthorized modifications, or failure to follow instructions." />
        {showSecondHeater && <LegacyToggleRow selected={!!form.second_heater_selected} onChange={v => set("second_heater_selected", v)} title="Add optional second heater" price={`${formatUSD(SECOND_HEATER_MONTHLY)} / month`} description="A second heater requires an additional suitable outlet or electrical circuit and remains subject to SF Sauna confirming electrical compatibility." />}
      </Section>}
      {policyVersion >= 2 && monthlyPrice != null && <RentalOptionsTotals form={form} monthly={monthlyPrice} installation={installFee ?? 0} delivery={deliveryFee} securityDeposit={securityDeposit} />}


    </div>
  );
};

// ---------- Preview step ----------
const PreviewStep = ({
  contract, onEdit, mismatchFlag,
}: { contract: any; onEdit: () => void; mismatchFlag: boolean }) => {
  return (
    <div className="space-y-6">
      {mismatchFlag && (
        <div className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 text-amber-900 p-3 text-sm">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            You chose a different sauna type than your original reservation. Our team will confirm inventory
            before your installation.
          </span>
        </div>
      )}
      <RentalSummaryPreview summary={contract.rental_summary_snapshot} />

      <Card>
        <CardContent className="pt-5">
          <h3 className="text-sm font-semibold mb-1">Master Rental Agreement</h3>
          <p className="text-sm text-muted-foreground mb-3">
            The full Master Agreement will be attached behind this Rental Summary in the final signed PDF.
          </p>
          <p className="text-xs text-muted-foreground">
            Signing this agreement will be available in the next step.
          </p>
        </CardContent>
      </Card>

      <div>
        <button
          onClick={onEdit}
          className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-4"
        >
          Need to change something? Edit the agreement
        </button>
      </div>
    </div>
  );
};

// ---------- Sign step ----------
const SignStep = ({
  contract, typedName, setTypedName, acks, setAcks, masterAgreementUrl,
}: {
  contract: any;
  typedName: string;
  setTypedName: (v: string) => void;
  acks: Record<string, boolean>;
  setAcks: (v: Record<string, boolean>) => void;
  masterAgreementUrl: string | null;
}) => {
  const nameMatches =
    signatureNamesMatch(typedName, contract.customer_legal_name);
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-border bg-card p-4 text-sm">
        <p className="text-foreground font-medium mb-1">Almost done — please review and sign.</p>
        <p className="text-muted-foreground">
          Confirm each acknowledgment below and type your full legal name to sign the agreement electronically.
          {masterAgreementUrl && (
            <>
              {" "}You can{" "}
              <a
                href={masterAgreementUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                open the Master Agreement in a new tab
              </a>{" "}
              at any time.
            </>
          )}
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Acknowledgments</h3>
        <div className="space-y-2">
          {ACKNOWLEDGMENTS.map((a) => (
            <label
              key={a.key}
              className={`flex items-start gap-3 rounded-md border p-3 cursor-pointer transition ${
                acks[a.key] ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/50"
              }`}
            >
              <input
                type="checkbox"
                checked={!!acks[a.key]}
                onChange={(e) => setAcks({ ...acks, [a.key]: e.target.checked })}
                className="mt-1 h-4 w-4"
              />
              <span className="text-sm text-foreground leading-relaxed">{a.text}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Electronic signature</h3>
        <p className="text-sm text-muted-foreground">
          Type your full legal name exactly as it appears on the agreement:{" "}
          <span className="text-foreground font-medium">{contract.customer_legal_name}</span>
        </p>
        <Input
          value={typedName}
          onChange={(e) => setTypedName(e.target.value)}
          placeholder="Type your full legal name"
          aria-label="Electronic signature"
          autoComplete="name"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          className={`font-serif text-lg tracking-wide ${nameMatches ? "border-primary" : ""}`}
        />
        <p className="text-xs text-muted-foreground">
          By clicking "Sign &amp; Complete", you agree that your typed name is your electronic signature and has
          the same legal effect as a handwritten signature.
        </p>
      </section>
    </div>
  );
};

// ---------- Signed confirmation ----------
const SignedStep = ({
  contract, signedPdfUrl,
}: { contract: any; signedPdfUrl: string | null }) => {
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-md border border-green-300 bg-green-50 text-green-900 p-4">
        <CheckCircle2 size={20} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-semibold">Rental Agreement signed</p>
          <p className="text-sm mt-1">
            Signed on{" "}
            {contract.signed_at
              ? new Date(contract.signed_at).toLocaleString("en-US", {
                  dateStyle: "long", timeStyle: "short",
                })
              : "just now"}
            . A copy is stored securely on your reservation.
          </p>
        </div>
      </div>

      <RentalSummaryPreview summary={contract.rental_summary_snapshot} />

      {signedPdfUrl && (
        <Card>
          <CardContent className="pt-5 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold">Signed PDF</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Includes your Rental Summary, signature audit page, and the full Master Agreement.
              </p>
            </div>
            <Button asChild variant="outline">
              <a href={signedPdfUrl} target="_blank" rel="noopener noreferrer">
                <Download className="mr-1.5" size={14} /> Download
              </a>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

// ---------- Small helpers ----------
const TermButton = ({
  months, price, installFee, active, onClick,
}: {
  months: number;
  price: number | null;
  installFee: number | null;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`flex flex-col items-center justify-center gap-0.5 h-20 rounded-md border text-sm font-medium transition ${
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-border bg-background hover:border-primary/60"
    }`}
  >
    <span>{commitmentLabel(months)}</span>
    <span className={`text-xs ${active ? "text-primary-foreground/90" : "text-muted-foreground"}`}>
      {price != null ? `${formatUSD(price)}/mo` : "—"}
    </span>
    <span className={`text-[10px] ${active ? "text-primary-foreground/80" : "text-muted-foreground/80"}`}>
      {installFee != null ? (installFee > 0 ? `+${formatUSD(installFee)} install fee` : "Free installation") : "—"}
    </span>
  </button>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <h3 className="text-sm font-semibold text-foreground">{title}</h3>
    {children}
  </section>
);

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1.5">
    <Label className="text-xs text-muted-foreground">{label}</Label>
    {children}
  </div>
);

const PriceRow = ({ label, value, hint, muted }: { label: string; value: string; hint?: string; muted?: boolean }) => (
  <div className="flex items-center justify-between px-3 py-2.5 text-sm">
    <div>
      <div className="text-foreground">{label}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
    <div className={muted ? "text-muted-foreground" : "text-foreground font-medium"}>{value}</div>
  </div>
);

const ToggleRow = ({ selected, onChange, title, price, description, yesDisabled = false }: {
  selected: boolean | null; onChange: (v: boolean) => void; title: string; price: string; description: string; yesDisabled?: boolean;
}) => (
  <div className={`rounded-md border p-3 ${selected === true ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
    <div className="flex items-start justify-between gap-3"><div className="flex-grow">
      <div className="flex flex-wrap justify-between gap-2"><span className="text-sm font-medium text-foreground">{title}</span><span className="text-sm text-foreground">{price}</span></div>
      <p className="text-xs text-muted-foreground mt-1">{description}</p>
      {selected === null && <p className="text-xs text-amber-700 mt-1">Selection required</p>}
    </div><div role="group" aria-label={title} className="flex shrink-0 gap-1">
      {[true, false].map(value => <Button key={String(value)} type="button" size="sm" variant={selected === value ? "default" : "outline"} aria-pressed={selected === value} disabled={value && yesDisabled} onClick={() => onChange(value)}>{value ? "Yes" : "No"}</Button>)}
    </div></div>
  </div>
);

const RentalOptionsTotals = ({form, monthly, installation, delivery, securityDeposit}: {form: FormState; monthly: number; installation: number; delivery: number; securityDeposit: number}) => {
  // Unanswered choices contribute nothing to the estimate; they never count as consent.
  const terms = rentalCommercialTerms({ monthly, months: form.commitment_months, installation, delivery, securityDeposit,
    choices: { insurance_selected: form.insurance_selected === true, second_heater_selected: form.second_heater_selected === true, pay_upfront_selected: form.pay_upfront_selected === true && upfrontEligible(form.commitment_months), premium_selected: form.premium_selected === true },
    insuranceMonthly: INSURANCE_MONTHLY, secondHeaterMonthly: SECOND_HEATER_MONTHLY });
  return <Section title="Payment summary"><div aria-live="polite" className="rounded-md border border-border divide-y divide-border bg-card">
    <PriceRow label="Monthly base rent" value={`${formatUSD(monthly)} / month`} />
    <PriceRow label="Monthly add-ons" value={`${formatUSD(terms.monthly_addons_cents / 100)} / month`} />
    {commercialPriceRows(terms).filter(row => !['SF Sauna Premium'].includes(row.label)).map(row => <PriceRow key={row.label} label={row.label} value={`${formatUSD(row.cents / 100)}${row.monthly ? " / month" : ""}`} />)}
    <PriceRow label="Installation" value={installation ? formatUSD(installation) : "Free"} />
    <PriceRow label="Delivery" value={formatUSD((terms.discounted_delivery_cents ?? terms.delivery_cents) / 100)} /><PriceRow label="Refundable security deposit" value={formatUSD(securityDeposit)} />
  </div><p className="text-xs text-muted-foreground">{unansweredOptions(form).length ? "Estimate excludes unanswered options. " : ""}Upfront payment is available for 12- or 24-month leases and includes rent and selected add-ons for the full initial term. Eligible charges receive 10% off; installation and the security deposit are excluded. Taxes and unconfirmed charges use the same discount policy when invoiced and are not estimated above. Reservation payments are credited separately.</p></Section>;
};

const LegacyToggleRow = ({selected, onChange, title, price, description}: {selected: boolean; onChange: (v:boolean)=>void; title:string; price:string; description:string}) => <div className={`rounded-md border p-3 ${selected ? "border-primary bg-primary/5" : "border-border bg-card"}`}><label className="flex items-start gap-3"><input type="checkbox" checked={selected} onChange={e=>onChange(e.target.checked)} className="mt-1 h-4 w-4"/><div className="flex-grow"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-foreground">{title}</span><span className="text-sm text-foreground">{price}</span></div><p className="text-xs text-muted-foreground mt-1">{description}</p></div></label></div>;
