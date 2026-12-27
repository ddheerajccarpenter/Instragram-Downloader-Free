import { Link } from 'react-router-dom';
import { Surface } from '../../components/Surface';
import { Seo } from '../../components/Seo';
import { PageTransition } from '../../components/PageTransition';

function InfoLayout({
  route,
  title,
  updated,
  children,
}: {
  route: 'about' | 'privacy' | 'terms' | 'contact';
  title: string;
  updated?: string;
  children: React.ReactNode;
}) {
  return (
    <PageTransition>
      <Seo route={route} />
      <article className="max-w-2xl space-y-5">
        <div>
          <h1 className="text-balance text-xl font-semibold text-[var(--ink)]">{title}</h1>
          {updated ? (
            <p className="mt-1 tabular-nums text-xs text-[var(--ink-subtle)]">Last updated: {updated}</p>
          ) : null}
        </div>
        <Surface className="space-y-4 p-5 text-pretty text-sm leading-relaxed text-[var(--ink-muted)] sm:p-6">
          {children}
        </Surface>
      </article>
    </PageTransition>
  );
}

export function AboutPage() {
  return (
    <InfoLayout route="about" title="About InstaVault">
      <p>
        InstaVault helps you save Instagram carousel slides and owned images as separate files with readable, numbered filenames — without bundling everything into a ZIP archive.
      </p>
      <p>
        Core local workflows work directly in your browser with no forced account. Optional Google sign-in syncs your download history and lets you keep private cloud backups when enabled.
      </p>
      <p>
        InstaVault relies strictly on official, authorized Instagram APIs for URL lookups and never scrapes private accounts or bypasses platform controls.
      </p>
    </InfoLayout>
  );
}

export function PrivacyPage() {
  return (
    <InfoLayout route="privacy" title="Privacy Policy" updated="December 2026">
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">1. Local-first storage</h2>
        <p>
          When you use InstaVault without signing in, your download history stays in your browser&apos;s local storage and is never uploaded to our servers. You can clear it at any time from Settings or History.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">2. Optional Google Sign-In</h2>
        <p>
          If you choose to sign in with Google, Firebase Authentication verifies your identity and Supabase stores your profile, history records, and optional private backups isolated strictly to your account ID.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">3. Analytics and advertising</h2>
        <p>
          We may enable Google Analytics (anonymized IP, aggregate pageviews without URL query parameters) and Google AdSense on public pages in the future. Pasted links and private account records are never shared with analytics or ad networks.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">4. Your controls</h2>
        <p>
          You can delete individual history entries, clear your entire history, disable cloud media backups, or remove saved media inside the app at any time. See <Link to="/contact" className="text-[var(--ink)] underline underline-offset-2">Contact</Link> for privacy requests.
        </p>
      </section>
    </InfoLayout>
  );
}

export function TermsPage() {
  return (
    <InfoLayout route="terms" title="Terms of Use" updated="December 2026">
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">1. Authorized use only</h2>
        <p>
          Only download or process media that you own or have permission from the copyright holder to save. InstaVault respects Instagram&apos;s official API boundaries and does not bypass private account restrictions.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">2. No warranty</h2>
        <p>
          InstaVault is provided as-is without guarantees of uninterrupted availability or compatibility with third-party platform changes.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-medium text-[var(--ink)]">3. Changes</h2>
        <p>
          We may update these terms as new features or domains are introduced. Continued use indicates acceptance of the updated terms.
        </p>
      </section>
    </InfoLayout>
  );
}

export function ContactPage() {
  const email = (import.meta.env.VITE_PUBLIC_CONTACT_EMAIL as string | undefined)?.trim();

  return (
    <InfoLayout route="contact" title="Contact">
      <p>
        For support questions, feedback, copyright inquiries, or privacy requests regarding InstaVault, reach out using the contact channel below.
      </p>
      {email ? (
        <p>
          Email:{' '}
          <a href={`mailto:${email}`} className="font-medium text-[var(--ink)] underline underline-offset-2">
            {email}
          </a>
        </p>
      ) : (
        <p className="text-xs text-[var(--ink-subtle)]">
          Public support email can be configured via <code className="font-mono">VITE_PUBLIC_CONTACT_EMAIL</code> before custom domain launch.
        </p>
      )}
    </InfoLayout>
  );
}
