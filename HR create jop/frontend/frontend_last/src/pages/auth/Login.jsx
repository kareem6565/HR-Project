import React, { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import useAuth from "../../hooks/useAuth";
import "./Login.css";

const LANG_KEY = "hera.login.lang";

const copy = {
  ar: {
    lang: "ar",
    switchLabel: "English",
    brandSub: "الموارد البشرية والتوظيف بالذكاء الاصطناعي",
    eyebrow: "مساحة عمل HERA",
    title: "أهلًا بعودتك",
    subtitle: "سجّل الدخول لمواصلة بناء قرارات توظيف أكثر ذكاءً.",
    emailLabel: "البريد الإلكتروني",
    emailPlaceholder: "name@company.com",
    passwordLabel: "كلمة المرور",
    passwordPlaceholder: "••••••••",
    showPassword: "إظهار كلمة المرور",
    hidePassword: "إخفاء كلمة المرور",
    submit: "تسجيل الدخول",
    submitting: "جارٍ التحقق...",
    accountNote: "لا تملك حسابًا؟ تواصل مع مسؤول الموارد البشرية.",
    copyright: "HERA · جميع الحقوق محفوظة",
    kicker: "توظيف HERA بالذكاء الاصطناعي",
    visualTitle: "التوظيف الأذكى يبدأ مع HERA",
    visualBody:
      "ارتقِ بالتوظيف عبر فحص ذكي للسير الذاتية، ومطابقة دقيقة للمواهب، وقرارات إنسانية مدعومة بالذكاء الاصطناعي.",
    previewBrand: "رؤى المواهب",
    previewLive: "تحليل مباشر",
    previewOverline: "مطابقة المرشحين",
    previewTitle: "مصمم منتجات أول",
    previewCount: "١٢ ملفًا",
    candidateName: "سارة ميتشل",
    candidateMeta: "مصممة منتجات · ٦ سنوات",
    skills: ["تصميم المنتجات", "Figma", "أبحاث المستخدمين"],
    match: "مطابقة",
    insightTitle: "تطابق قوي في الخبرة",
    insightBody: "تم العثور على ٥ من ٦ متطلبات للوظيفة",
    humanReview: "المراجعة البشرية مفعّلة",
    chipTitle: "تم التحقق من المهارات",
    chipBody: "أدلة من السيرة الذاتية",
    matchTitle: "أفضل تطابق",
    matchBody: "المرشح في المرتبة الأولى",
    bottomLeft: "بقيادة الإنسان · بدعم الذكاء الاصطناعي",
    bottomRight: "توظيف بقرارات أوضح",
    errors: {
      invalid: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
      locked: (minutes) =>
        minutes
          ? `محاولات فاشلة كثيرة. حاول مرة أخرى بعد نحو ${minutes} دقيقة.`
          : "محاولات فاشلة كثيرة. حاول مرة أخرى لاحقًا.",
      disabled: "تسجيل الدخول بكلمة المرور معطّل على هذا النشر.",
      network: "تعذّر تسجيل الدخول. تحقّق من الاتصال وحاول مرة أخرى.",
    },
  },
  en: {
    lang: "en",
    switchLabel: "العربية",
    brandSub: "AI HR & Recruitment",
    eyebrow: "HERA WORKSPACE",
    title: "Welcome back",
    subtitle: "Sign in to keep building smarter hiring decisions.",
    emailLabel: "Email",
    emailPlaceholder: "name@company.com",
    passwordLabel: "Password",
    passwordPlaceholder: "••••••••",
    showPassword: "Show password",
    hidePassword: "Hide password",
    submit: "Sign in",
    submitting: "Signing in...",
    accountNote: "No account yet? Contact your HR administrator.",
    copyright: "HERA · All rights reserved",
    kicker: "HERA AI RECRUITMENT",
    visualTitle: "Smarter hiring starts with HERA",
    visualBody:
      "Raise the bar with intelligent CV screening, precise talent matching and human decisions supported by AI.",
    previewBrand: "Talent insights",
    previewLive: "Live analysis",
    previewOverline: "CANDIDATE MATCH",
    previewTitle: "Senior Product Designer",
    previewCount: "12 profiles",
    candidateName: "Sarah Mitchell",
    candidateMeta: "Product Designer · 6 years",
    skills: ["Product design", "Figma", "Research"],
    match: "match",
    insightTitle: "Strong experience match",
    insightBody: "5 of 6 role requirements found",
    humanReview: "Human review enabled",
    chipTitle: "Skills verified",
    chipBody: "Evidence from CV",
    matchTitle: "Top match",
    matchBody: "Candidate ranked #1",
    bottomLeft: "HUMAN-LED · AI-ASSISTED",
    bottomRight: "HIRING WITH CLARITY",
    errors: {
      invalid: "Invalid email or password.",
      locked: (minutes) =>
        minutes
          ? `Too many failed attempts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`
          : "Too many failed attempts. Try again later.",
      disabled: "Password sign-in is turned off on this deployment.",
      network: "Could not sign in. Check your connection and try again.",
    },
  },
};

function readLang() {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "ar" || saved === "en") return saved;
  } catch {
    /* storage can be unavailable; fall back to Arabic */
  }
  return "ar";
}

function messageFor(error, t) {
  const status = error?.response?.status;
  if (status === 401) return t.errors.invalid;
  if (status === 429) {
    const seconds = Number(error?.response?.headers?.["retry-after"]);
    const minutes = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : null;
    return t.errors.locked(minutes);
  }
  if (status === 403) return t.errors.disabled;
  return t.errors.network;
}

export default function Login() {
  const { login, status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [lang, setLang] = useState(readLang);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const t = copy[lang];
  const dir = lang === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    return () => {
      document.documentElement.lang = "en";
      document.documentElement.dir = "ltr";
    };
  }, [lang, dir]);

  const switchLang = () => {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const from = location.state?.from;
  const target = from?.pathname
    ? `${from.pathname}${from.search || ""}${from.hash || ""}`
    : "/dashboard";

  if (status === "authenticated" && user) {
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate(target, { replace: true });
    } catch (err) {
      setError(messageFor(err, t));
      setSubmitting(false);
    }
  };

  return (
    <main className="lg-page" dir={dir}>
      <section className="lg-auth-layout">
        <div className="lg-auth-form-side">
          <div className="lg-auth-form-wrap">
            <Link className="lg-auth-brand" to="/landing">
              <img src="/brand/hera-icon-light.svg" alt="" />
              <span className="lg-auth-brand-copy">
                <strong>HERA</strong>
                <span>{t.brandSub}</span>
              </span>
            </Link>

            <div className="lg-auth-heading">
              <button
                type="button"
                className="lg-hera-language-toggle"
                onClick={switchLang}
                lang={lang === "ar" ? "en" : "ar"}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                  <path
                    d="M3 12h18M12 3c2.5 2.4 3.8 5.4 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
                {t.switchLabel}
              </button>
              <p className="lg-auth-eyebrow">{t.eyebrow}</p>
              <h1>{t.title}</h1>
              <p>{t.subtitle}</p>
            </div>

            {error ? (
              <div className="lg-auth-alert lg-auth-alert-error" role="alert">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
                <span>{error}</span>
              </div>
            ) : null}

            <form className="lg-auth-form" onSubmit={handleSubmit}>
              <div className="lg-auth-field">
                <label htmlFor="login-email">{t.emailLabel}</label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  dir="ltr"
                  autoComplete="username"
                  placeholder={t.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="lg-auth-field">
                <label htmlFor="login-password">{t.passwordLabel}</label>
                <div className="lg-password-control" dir="ltr">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder={t.passwordPlaceholder}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="lg-password-toggle"
                    aria-label={showPassword ? t.hidePassword : t.showPassword}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    <svg className="lg-eye-open" aria-hidden="true" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"
                        stroke="currentColor"
                        strokeWidth="1.7"
                      />
                      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
                    </svg>
                    <svg className="lg-eye-closed" aria-hidden="true" viewBox="0 0 24 24" fill="none">
                      <path
                        d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              <button
                className="lg-auth-submit"
                type="submit"
                aria-busy={submitting}
                disabled={submitting}
              >
                <span>{submitting ? t.submitting : t.submit}</span>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M5 12h14m-6-6 6 6-6 6"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </form>

            <p className="lg-auth-account-note">{t.accountNote}</p>
            <p className="lg-auth-copyright">
              © {new Date().getFullYear()} {t.copyright}
            </p>
          </div>
        </div>

        <aside className="lg-auth-visual" aria-label={t.kicker}>
          <div className="lg-visual-orbit lg-visual-orbit-one" />
          <div className="lg-visual-orbit lg-visual-orbit-two" />
          <div className="lg-visual-content">
            <div className="lg-visual-copy">
              <span className="lg-visual-kicker">
                <span className="lg-kicker-dot" /> {t.kicker}
              </span>
              <h2>{t.visualTitle}</h2>
              <p>{t.visualBody}</p>
            </div>

            <div className="lg-product-preview" aria-hidden="true">
              <div className="lg-preview-topbar">
                <div className="lg-preview-brand">
                  <img src="/brand/hera-icon-dark.svg" alt="" />
                  <span>{t.previewBrand}</span>
                </div>
                <span className="lg-preview-live">
                  <i /> {t.previewLive}
                </span>
              </div>
              <div className="lg-preview-body">
                <div className="lg-preview-title-row">
                  <div>
                    <span className="lg-preview-overline">{t.previewOverline}</span>
                    <strong>{t.previewTitle}</strong>
                  </div>
                  <span className="lg-preview-count">{t.previewCount}</span>
                </div>
                <div className="lg-candidate-card">
                  <div className="lg-candidate-avatar">SM</div>
                  <div className="lg-candidate-info">
                    <strong>{t.candidateName}</strong>
                    <span>{t.candidateMeta}</span>
                    <div className="lg-skill-list">
                      {t.skills.map((skill) => (
                        <span key={skill}>{skill}</span>
                      ))}
                    </div>
                  </div>
                  <div className="lg-match-score">
                    <span className="lg-score-ring">
                      <b>92</b>
                    </span>
                    <small>{t.match}</small>
                  </div>
                </div>
                <div className="lg-insight-card">
                  <span className="lg-insight-icon">
                    <svg viewBox="0 0 24 24" fill="none">
                      <path
                        d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm6 11 .9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9L18 14Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <div>
                    <strong>{t.insightTitle}</strong>
                    <span>{t.insightBody}</span>
                  </div>
                  <span className="lg-insight-check">✓</span>
                </div>
                <div className="lg-preview-footer">
                  <span>
                    <i className="lg-human-dot" /> {t.humanReview}
                  </span>
                  <span className="lg-preview-progress">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
              <div className="lg-floating-chip">
                <span className="lg-floating-check">✓</span>
                <span>
                  <b>{t.chipTitle}</b>
                  <small>{t.chipBody}</small>
                </span>
              </div>
              <div className="lg-floating-match">
                <span>↗</span>
                <div>
                  <b>{t.matchTitle}</b>
                  <small>{t.matchBody}</small>
                </div>
              </div>
            </div>

            <div className="lg-visual-bottom">
              <span>{t.bottomLeft}</span>
              <span>{t.bottomRight}</span>
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
