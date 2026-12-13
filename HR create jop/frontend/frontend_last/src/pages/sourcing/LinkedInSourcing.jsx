import React, { useEffect, useRef, useState } from "react";
import { Search, Users, Sparkles, Radar, MapPin, Building2, ExternalLink, TriangleAlert, MailSearch, LoaderCircle, PenLine, Wand2, X, Send, Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { getJobs } from "../../services/jobService";
import {
  searchLinkedInCandidates,
  enrichSourcingCandidate,
  getOutreachDraft,
  personalizeOutreachDraft,
} from "../../services/sourcingService";

// LinkedIn candidate sourcing: HR describes who they need, HERA runs a real
// sourcing search through the backend (services/sourcingService.js) and shows
// the suggested profiles with their fit evidence.

const SEARCH_PHASES = [
  "Reading your requirements…",
  "Scanning LinkedIn profiles…",
  "Ranking candidates by fit…",
];

const PHASE_ROTATE_MS = 1800;

export default function LinkedInSourcing() {
  const reduceMotion = useReducedMotion();
  const rise = (delay = 0) =>
    reduceMotion ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] } };
  const appendNeed = (text) => setNeeds((prev) => (prev.trim() ? `${prev.trim()}, ${text}` : text));
  const [jobs, setJobs] = useState([]);
  const [jobId, setJobId] = useState("");
  const [needs, setNeeds] = useState("");
  const [phase, setPhase] = useState("idle"); // idle | searching | done
  const [phaseText, setPhaseText] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [enrichingId, setEnrichingId] = useState(null);
  const [enrichNote, setEnrichNote] = useState("");
  const [draft, setDraft] = useState(null); // { candidateId, to, subject, body, personalized }
  const [draftLoading, setDraftLoading] = useState(false);
  const [personalizing, setPersonalizing] = useState(false);
  const rotator = useRef(null);

  useEffect(() => {
    let cancelled = false;
    getJobs()
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.jobs || data?.items || [];
        setJobs(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (rotator.current) clearInterval(rotator.current);
    };
  }, []);

  const startTheater = () => {
    let step = 0;
    setPhaseText(SEARCH_PHASES[0]);
    if (rotator.current) clearInterval(rotator.current);
    rotator.current = setInterval(() => {
      step = (step + 1) % SEARCH_PHASES.length;
      setPhaseText(SEARCH_PHASES[step]);
    }, PHASE_ROTATE_MS);
  };

  const stopTheater = () => {
    if (rotator.current) {
      clearInterval(rotator.current);
      rotator.current = null;
    }
  };

  const runSearch = async (event) => {
    event.preventDefault();
    if (!needs.trim() && !jobId) {
      setError("Describe who you need, or pick a job to source for.");
      return;
    }
    setError("");
    setResult(null);
    setPhase("searching");
    startTheater();
    try {
      const data = await searchLinkedInCandidates({ jobId, needs: needs.trim() });
      setResult(data);
      setPhase("done");
    } catch (err) {
      setPhase("idle");
      setError(err?.message || "The search could not be completed.");
    } finally {
      stopTheater();
    }
  };

  const findEmail = async (candidate) => {
    setEnrichingId(candidate.id);
    setEnrichNote("");
    try {
      const enriched = await enrichSourcingCandidate(candidate.id);
      setResult((prev) => ({
        ...prev,
        candidates: prev.candidates.map((c) => (c.id === candidate.id ? { ...c, ...enriched } : c)),
      }));
      if (!enriched.email) setEnrichNote(`No email found for ${candidate.name}.`);
    } catch {
      setEnrichNote(`The email search for ${candidate.name} could not be completed.`);
    } finally {
      setEnrichingId(null);
    }
  };

  const openDraft = async (candidate) => {
    setDraftLoading(true);
    setDraft({ candidateId: candidate.id, to: candidate.email, subject: "", body: "", personalized: false, name: candidate.name });
    try {
      const data = await getOutreachDraft(candidate.id);
      setDraft({ ...data, name: candidate.name });
    } catch {
      setDraft(null);
      setEnrichNote(`The draft for ${candidate.name} could not be prepared.`);
    } finally {
      setDraftLoading(false);
    }
  };

  const personalizeDraft = async () => {
    if (!draft) return;
    setPersonalizing(true);
    try {
      const data = await personalizeOutreachDraft(draft.candidateId);
      setDraft((prev) => ({ ...prev, ...data }));
    } catch {
      // keep the current draft; personalization is a bonus
    } finally {
      setPersonalizing(false);
    }
  };

  const mailtoHref = draft
    ? `mailto:${draft.to || ""}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`
    : "#";

  const selectedJob = jobs.find((j) => String(j.id) === String(jobId));

  return (
    <section className="content-grid sourcing-grid">
      <motion.header className="page-header sourcing-page-header sourcing-hero-banner" {...rise(0)}>
        <span className="dashboard-hero-orb dashboard-hero-orb-a" aria-hidden="true" />
        <span className="dashboard-hero-orb dashboard-hero-orb-b" aria-hidden="true" />
        <span className="sourcing-in-badge" aria-hidden="true">in</span>
        <div>
          <p className="page-eyebrow">HERA · Sourcing</p>
          <h1>LinkedIn Sourcing</h1>
          <p className="page-subtitle">Find the right talent on LinkedIn and bring them into your hiring pipeline, ranked by fit with evidence.</p>
        </div>
      </motion.header>
      <motion.div className="panel sourcing-hero" {...rise(0.08)}>
        <p className="eyebrow"><Radar size={13} aria-hidden="true" /> LINKEDIN SOURCING</p>
        <h2>Tell HERA who you need. Get candidates from LinkedIn.</h2>
        <p className="sourcing-hero-sub">
          Skip the Boolean search. Describe the person you are looking for, or attach
          a job, and HERA suggests LinkedIn candidates ranked by fit.
        </p>

        <form className="sourcing-form" onSubmit={runSearch}>
          <label htmlFor="sourcing-job">Job (optional)</label>
          <select
            id="sourcing-job"
            value={jobId}
            onChange={(event) => setJobId(event.target.value)}
          >
            <option value="">No specific job</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>{job.title}</option>
            ))}
          </select>

          <label htmlFor="sourcing-needs">Who do you need?</label>
          <textarea
            id="sourcing-needs"
            rows="4"
            value={needs}
            onChange={(event) => setNeeds(event.target.value)}
            placeholder="e.g. Senior backend engineer, 5+ years Python and PostgreSQL, fintech experience, Cairo or remote-friendly"
          />

          <div className="sourcing-quick-chips" aria-label="Quick additions">
            {["Cairo or remote-friendly", "5+ years experience", "Open to work"].map((chip) => (
              <button key={chip} type="button" onClick={() => appendNeed(chip)}>
                <Plus size={12} aria-hidden="true" /> {chip}
              </button>
            ))}
          </div>

          {error && <p className="hera-note hera-error" role="alert">{error}</p>}

          <button type="submit" className="primary sourcing-submit" disabled={phase === "searching"}>
            <Search size={16} aria-hidden="true" />
            {phase === "searching" ? "Searching LinkedIn…" : "Find candidates"}
          </button>
          <p className="sourcing-ai-note">
            <Sparkles size={13} aria-hidden="true" /> AI-powered sourcing — HERA ranks by fit evidence; you decide who to contact.
          </p>
        </form>
      </motion.div>

      <motion.div className="panel sourcing-results" aria-live="polite" {...rise(0.14)}>
        {phase === "idle" && (
          <div className="sourcing-idle">
            <Radar size={40} aria-hidden="true" className="sourcing-idle-icon" />
            <h3>Your candidate suggestions appear here</h3>
            <p>Ranked by fit, with the evidence behind each match.</p>
          </div>
        )}

        {phase === "searching" && (
          <div className="sourcing-searching" role="status">
            <div className="sourcing-radar" aria-hidden="true">
              <span className="sourcing-radar-sweep" />
              <span className="sourcing-in-mark" aria-hidden="true">in</span>
            </div>
            <p className="sourcing-phase-text">{phaseText}</p>
            <div className="sourcing-skeleton-list" aria-hidden="true">
              <span className="motion-skeleton" style={{ height: 56 }} />
              <span className="motion-skeleton" style={{ height: 56, animationDelay: "120ms" }} />
              <span className="motion-skeleton" style={{ height: 56, animationDelay: "240ms" }} />
            </div>
          </div>
        )}

        {phase === "done" && result && result.status === "failed" && (
          <div className="sourcing-empty" role="alert">
            <TriangleAlert size={40} aria-hidden="true" className="sourcing-idle-icon" />
            <h3>The search could not be completed</h3>
            <p>{result.errorMessage}</p>
          </div>
        )}

        {phase === "done" && result && result.status === "unavailable" && (
          <div className="sourcing-empty">
            <Users size={40} aria-hidden="true" className="sourcing-idle-icon" />
            <h3>LinkedIn sourcing is not enabled yet</h3>
            <p>
              The sourcing engine is built and ready. Once it is switched on for this
              workspace, ranked candidate suggestions from LinkedIn will appear here
              with fit scores and profile evidence.
            </p>
            {needs.trim() && (
              <p className="sourcing-criteria"><Sparkles size={13} aria-hidden="true" /> Looking for: {needs.trim()}</p>
            )}
          </div>
        )}

        {phase === "done" && result && result.status === "ok" && (
          <div className="sourcing-results-live">
            <div className="sourcing-results-head">
              <h3>
                {result.candidates.length}{" "}
                {result.candidates.length === 1 ? "candidate" : "candidates"} found
              </h3>
              {(needs.trim() || selectedJob) && (
                <p className="sourcing-criteria">
                  <Sparkles size={13} aria-hidden="true" />{" "}
                  {selectedJob ? `For: ${selectedJob.title}` : `Looking for: ${needs.trim()}`}
                </p>
              )}
            </div>
            <ul className="sourcing-candidate-list motion-stagger">
            {(result.candidates || []).map((c) => (
              <li key={c.id} className="sourcing-candidate-card">
                <span className="sourcing-candidate-avatar" aria-hidden="true">
                  {(c.name || "?").split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
                </span>
                <div className="sourcing-candidate-main">
                  <strong dir="auto">{c.name}</strong>
                  {c.headline && <span dir="auto">{c.headline}</span>}
                  <span className="sourcing-candidate-meta">
                    {c.currentTitle && (
                      <span><Building2 size={12} aria-hidden="true" /> {c.currentTitle}{c.currentCompany ? ` at ${c.currentCompany}` : ""}</span>
                    )}
                    {c.location && (
                      <span><MapPin size={12} aria-hidden="true" /> {c.location}</span>
                    )}
                  </span>
                </div>
                {typeof c.fitScore === "number" && (
                  <span
                    className="sourcing-match-ring"
                    role="img"
                    aria-label={`Fit score ${Math.round(c.fitScore)} percent`}
                    style={{ background: `conic-gradient(#1e7a4f ${Math.min(100, Math.max(0, c.fitScore))}%, var(--hera-sage) 0)` }}
                  >
                    <span><strong>{Math.round(c.fitScore)}%</strong><small>Match</small></span>
                  </span>
                )}
                <span className="sourcing-candidate-actions">
                  {c.email ? (
                    <a className="sourcing-candidate-link" href={`mailto:${c.email}`}>
                      {c.email}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="sourcing-candidate-link sourcing-find-email"
                      onClick={() => findEmail(c)}
                      disabled={enrichingId === c.id}
                    >
                      {enrichingId === c.id ? (
                        <><LoaderCircle size={12} aria-hidden="true" className="sourcing-spin" /> Finding email…</>
                      ) : (
                        <><MailSearch size={12} aria-hidden="true" /> Find email</>
                      )}
                    </button>
                  )}
                  {c.profileUrl && (
                    <a
                      className="sourcing-candidate-link"
                      href={c.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Profile <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    className="sourcing-candidate-link sourcing-find-email"
                    onClick={() => openDraft(c)}
                  >
                    <PenLine size={12} aria-hidden="true" /> Draft outreach
                  </button>
                </span>
              </li>
            ))}
            </ul>
            {enrichNote && <p className="hera-note" role="status">{enrichNote}</p>}
          </div>
        )}
      </motion.div>

      {draft && (
        <div className="sourcing-draft-overlay" role="dialog" aria-modal="true" aria-label="Outreach draft">
          <div className="sourcing-draft-modal">
            <div className="sourcing-draft-head">
              <h3>Outreach to {draft.name}</h3>
              <button type="button" className="sourcing-draft-close" onClick={() => setDraft(null)} aria-label="Close">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {draftLoading ? (
              <p className="sourcing-phase-text"><LoaderCircle size={14} aria-hidden="true" className="sourcing-spin" /> Preparing the draft…</p>
            ) : (
              <>
                <label htmlFor="draft-subject">Subject</label>
                <input
                  id="draft-subject"
                  value={draft.subject}
                  onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                />
                <label htmlFor="draft-body">Message</label>
                <textarea
                  id="draft-body"
                  rows="9"
                  value={draft.body}
                  onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                />
                {draft.personalized && (
                  <p className="sourcing-criteria"><Sparkles size={13} aria-hidden="true" /> Personalized by HERA</p>
                )}
                {!draft.to && (
                  <p className="hera-note">No email on file for this candidate yet. Use Find email first.</p>
                )}
                <div className="sourcing-draft-actions">
                  <button
                    type="button"
                    className="sourcing-candidate-link sourcing-find-email"
                    onClick={personalizeDraft}
                    disabled={personalizing}
                  >
                    {personalizing ? (
                      <><LoaderCircle size={12} aria-hidden="true" className="sourcing-spin" /> Personalizing…</>
                    ) : (
                      <><Wand2 size={12} aria-hidden="true" /> AI personalize</>
                    )}
                  </button>
                  <a
                    className={`primary sourcing-send ${!draft.to ? "sourcing-send-disabled" : ""}`}
                    href={draft.to ? mailtoHref : undefined}
                    aria-disabled={!draft.to}
                    onClick={draft.to ? () => setDraft(null) : (e) => e.preventDefault()}
                  >
                    <Send size={14} aria-hidden="true" /> Open in email
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
