import { useRef, useState, type FormEvent } from "react";
import { useSEO } from "@/hooks/useSEO";
import { productionEnabled, previewEnabled, services } from "@/lib/runtime";
import {
  applicationQuestions,
  validateHardwareApplication,
} from "../../supabase/functions/_shared/hardwareApplication";

export default function FoundingHardwareEngineer() {
  useSEO({
    title: "Founding Hardware Engineer — SF Sauna",
    description:
      "Build the next generation of home sauna. Hands-on electrical and mechanical engineering in San Francisco and China. Salary + meaningful equity.",
    canonical:
      "https://www.sfsaunarental.com/careers/founding-hardware-engineer",
  });
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState("");
  const request = useRef({ fingerprint: "", id: "" });
  const sendingRef = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingRef.current) return;
    setError("");
    if (!productionEnabled) {
      setError(
        "This is a preview. Open the live website to submit your application.",
      );
      return;
    }
    const form = new FormData(event.currentTarget);
    let application;
    try {
      application = validateHardwareApplication(
        Object.fromEntries(form.entries()),
      );
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    const fingerprint = JSON.stringify(application);
    if (request.current.fingerprint !== fingerprint)
      request.current = { fingerprint, id: crypto.randomUUID() };
    sendingRef.current = true;
    setSending(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(
        services.supabaseUrl + "/functions/v1/hardware-application",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey:
              import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
              import.meta.env.VITE_SUPABASE_ANON_KEY ||
              "",
          },
          body: JSON.stringify({
            request_id: request.current.id,
            application,
            website: form.get("website") || "",
          }),
          signal: controller.signal,
        },
      );
      const result = await response.json();
      if (!response.ok || result.ok !== true)
        throw Error(
          result.error ||
            "We couldn't confirm your application. Please try again.",
        );
      setReceived(true);
    } catch (e) {
      setError(
        controller.signal.aborted
          ? "We couldn't confirm receipt. Please try again; your answers are still here."
          : e instanceof Error
            ? e.message
            : "Please try again.",
      );
    } finally {
      clearTimeout(timer);
      sendingRef.current = false;
      setSending(false);
    }
  }
  const input =
    "mt-2 block w-full rounded-lg border border-[#d8ddcf] bg-white px-3.5 py-3 text-base text-[#23382b] outline-none focus:border-[#355840] focus:ring-2 focus:ring-[#355840]/15 disabled:opacity-60";
  return (
    <main className="min-h-screen bg-[#f6f4ee] text-[#23382b]">
      <div className="mx-auto max-w-3xl px-5 py-10 md:py-16">
        <a href="/" className="text-sm font-semibold tracking-[0.16em]">
          SF SAUNA
        </a>
        <p className="mt-12 text-xs font-semibold uppercase tracking-[0.18em] text-[#66715e]">
          We’re hiring
        </p>
        <h1 className="mt-3 font-heading text-4xl leading-[1.08] tracking-tight md:text-6xl">
          Founding Hardware Engineer
        </h1>
        <p className="mt-5 text-xl font-medium">
          Build the next generation of home sauna.
        </p>
        <p className="mt-4 text-sm leading-relaxed text-[#66715e]">
          San Francisco / China <span aria-hidden="true">|</span> Full-time{" "}
          <span aria-hidden="true">|</span> Salary + meaningful equity
        </p>

        <section
          aria-labelledby="apply-heading"
          className="my-12 rounded-2xl border border-[#d8ddcf] bg-[#fffefa] p-6 md:p-9"
        >
          {received ? (
            <div role="status">
              <h2 className="font-heading text-3xl">Application received.</h2>
              <p className="mt-3 leading-relaxed">
                Thanks for sharing your work. We’ll review your application and
                reach out if there’s a fit.
              </p>
            </div>
          ) : (
            <>
              <h2 id="apply-heading" className="font-heading text-2xl">
                Apply for the role
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#66715e]">
                Tell us what you’ve built and how you think.
              </p>
              {previewEnabled && (
                <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                  Preview only. Applications can be submitted on the live
                  website.
                </p>
              )}
              <form
                onSubmit={submit}
                className="mt-7 space-y-6"
                aria-label="Hardware engineer application"
              >
                <fieldset disabled={sending} className="space-y-6">
                  <legend className="sr-only">Your application</legend>
                  <label className="block text-sm font-medium">
                    Name
                    <input
                      name="name"
                      autoComplete="name"
                      required
                      maxLength={160}
                      className={input}
                    />
                  </label>
                  <div className="grid gap-6 sm:grid-cols-2">
                    <label className="block text-sm font-medium">
                      Phone
                      <input
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        required
                        maxLength={60}
                        className={input}
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      Email
                      <input
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                        className={input}
                      />
                    </label>
                  </div>
                  <label className="block text-sm font-medium">
                    Share something impressive you've built.
                    <span
                      id="work-help"
                      className="mt-2 block font-normal leading-relaxed text-[#66715e]"
                    >
                      Projects, portfolios, videos, technical write-ups or other
                      demonstrations of your work are welcome.
                    </span>
                    <input
                      name="work_url"
                      type="url"
                      inputMode="url"
                      aria-describedby="work-help"
                      placeholder="https://"
                      required
                      maxLength={2048}
                      className={input}
                    />
                  </label>
                  {applicationQuestions.map((q) => (
                    <label
                      key={q.name}
                      className="block text-sm font-medium leading-relaxed"
                    >
                      {q.label}
                      <textarea
                        name={q.name}
                        required
                        maxLength={5000}
                        rows={4}
                        className={input + " min-h-28 resize-y"}
                      />
                    </label>
                  ))}
                  <div className="hidden" aria-hidden="true">
                    <label>
                      Leave this empty
                      <input name="website" tabIndex={-1} autoComplete="off" />
                    </label>
                  </div>
                </fieldset>
                {error && (
                  <p role="alert" className="text-sm text-red-800">
                    {error}
                  </p>
                )}
                <p className="text-xs leading-relaxed text-[#66715e]">
                  Your submission will be shared with the SF Sauna hiring team
                  to review your application.
                </p>
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full rounded-lg bg-[#294532] px-5 py-3.5 text-base font-medium text-white transition hover:bg-[#385b42] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#294532] disabled:opacity-60"
                >
                  {sending ? "Submitting…" : "Submit application"}
                </button>
              </form>
            </>
          )}
        </section>

        <article className="space-y-10 pb-12 text-base leading-relaxed [&_h2]:mb-4 [&_h2]:font-heading [&_h2]:text-2xl [&_p+p]:mt-4">
          <section>
            <h2>About us</h2>
            <p>
              SF Sauna rents and sells premium home saunas. We have ~50 saunas
              in our fleet, over 80 customers served, ~$17k in monthly recurring
              revenue and established manufacturing partnerships.
            </p>
            <p>
              We're developing the next generation of home sauna: a
              battery-integrated traditional sauna that delivers high-power
              heating performance from a standard residential outlet.
            </p>
            <p>
              Our longer-term ambition is to develop precision health hardware
              that uses sensory stimulation to help people manage chronic health
              conditions and improve their physical well-being.
            </p>
          </section>
          <section>
            <h2>The role</h2>
            <p>
              You'll own the engineering, fabrication, testing, certification
              and manufacturing of our next-generation sauna, including its
              battery system, heater, controls and enclosure.
            </p>
            <p>
              We have a preliminary architecture, early prototypes and
              established manufacturing partners. You'll work directly with the
              founder and our manufacturing partners in China to bring the
              product from its current state to NRTL-certified, production-ready
              hardware by the end of 2027.
            </p>
            <p>
              Certification and engineering will happen in parallel from day
              one. You'll actively drive preliminary engineering investigations,
              technical interpretations, relationships with certification
              engineers and experimental testing to resolve uncertainty early.
            </p>
          </section>
          <section>
            <h2>Who we're looking for</h2>
            <ul className="list-disc space-y-3 pl-5">
              <li>
                An exceptionally capable, hands-on electrical and mechanical
                engineer who loves building things.
              </li>
              <li>
                Unusually high agency, resourcefulness, intellectual curiosity
                and technical rigor.
              </li>
              <li>
                Someone who enjoys navigating difficult institutional problems
                as much as difficult engineering problems.
              </li>
              <li>
                Excited to spend substantial time in both San Francisco and
                China, sourcing parts, working with factories and rapidly
                iterating on hardware.
              </li>
              <li>
                Ambitious about owning entire products and building a company.
              </li>
            </ul>
            <p className="mt-5 font-medium">
              We care more about what you've built and how you think than your
              credentials or years of experience.
            </p>
          </section>
          <section>
            <h2>What we offer</h2>
            <p>
              Extensive technical ownership, direct collaboration with the
              founder, an established commercial business, development
              resources, salary, performance-based compensation and meaningful
              equity.
            </p>
            <p>
              <strong>Start:</strong> As early as March 2027 (part-time),
              full-time by July.
            </p>
          </section>
          <section>
            <h2>Application &amp; interview process</h2>
            <ol className="list-decimal space-y-4 pl-5">
              <li>
                <strong>Apply:</strong> Share something impressive you've built.
                Projects, portfolios, videos, technical write-ups or other
                demonstrations of your work are welcome.
              </li>
              <li>
                <strong>Conversation &amp; project deep dive (60 min):</strong>{" "}
                Your interests, ambitions and the technical details of something
                you've built.
              </li>
              <li>
                <strong>First-principles engineering (30 min):</strong>{" "}
                Collaborative whiteboarding.
              </li>
              <li>
                <strong>Certification challenge:</strong> An open-ended,
                take-home investigation.
              </li>
              <li>
                <strong>Paid working trial (1–10 days):</strong> Work together
                on a real engineering problem.
              </li>
            </ol>
          </section>
        </article>
        <footer className="border-t border-[#d8ddcf] pt-6 text-sm text-[#66715e]">
          <a href="/">SF Sauna</a> <span aria-hidden="true">·</span>{" "}
          <a href="/policies" className="underline underline-offset-4">
            Privacy &amp; policies
          </a>
        </footer>
      </div>
    </main>
  );
}
