import Link from "next/link";
import { DemoButton } from "@/app/demo-button";
import { computeBalances, computeSettlement } from "@/lib/balances";
import { DEMO, demoLedger } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { toDative } from "@/lib/romanian";

const REPO_URL = "https://github.com/anapascu-08/expense-splitter";

const FEATURES = [
  {
    title: "Împarți cum vrei",
    text: "Egal, pe sume exacte, pe procente sau pe cote.",
  },
  {
    title: "Mai multe valute",
    text: "Fiecare cheltuială își păstrează valuta și cursul la care ai introdus-o.",
  },
  {
    title: "Inviți cu un link",
    text: "Prietenii intră în grup și își preiau numele, cu tot cu istoric.",
  },
];

// What a signed-out visitor sees on "/". The preview card runs the app's own
// balance and settlement code over the demo fixture.
export function Landing() {
  const { members, expenses, payments } = demoLedger();
  const settlement = computeSettlement(
    computeBalances(members, expenses, payments)
  );
  const total = expenses.reduce((sum, e) => sum + e.amount, 0);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-14 px-4 py-12 lg:max-w-6xl lg:py-20">
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col gap-5">
          <h1 className="text-4xl font-semibold tracking-tight text-balance lg:text-5xl">
            Cine cui datorează, după fiecare ieșire
          </h1>
          <p className="max-w-prose text-lg text-muted">
            Notezi ce a plătit fiecare, iar Expense Splitter îți spune cine cui
            dă bani ca să fiți chit.
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <DemoButton variant="primary" />
            <Link href="/register" className="btn">
              Creează cont
            </Link>
          </div>
          <p className="text-sm text-muted">
            Demo-ul pornește fără cont, cu un grup deja completat.
          </p>
        </div>

        <section
          aria-labelledby="preview-title"
          className="card flex flex-col gap-4 p-5 sm:p-6"
        >
          <div>
            <h2 id="preview-title" className="text-lg font-medium">
              {DEMO.groupName}
            </h2>
            <p className="text-sm text-muted">
              {members.length} prieteni, {expenses.length} cheltuieli,{" "}
              {formatMoney(total, "RON")} în total
            </p>
          </div>
          <ul className="flex flex-col divide-y divide-border border-t border-border">
            {settlement.map((t) => (
              <li
                key={`${t.fromId}-${t.toId}`}
                className="flex items-baseline justify-between gap-4 py-3"
              >
                <span>
                  <span className="font-medium">{t.fromName}</span> îi dă{" "}
                  <span className="font-medium">{toDative(t.toName)}</span>
                </span>
                <span className="shrink-0 text-lg font-semibold tabular-nums">
                  {formatMoney(t.amount, "RON")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-label="Ce poate face" className="border-t border-border pt-8">
        <ul className="grid gap-6 sm:grid-cols-3 sm:gap-8">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex flex-col gap-1">
              <h2 className="font-medium">{f.title}</h2>
              <p className="text-sm text-muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted">
        Codul aplicației e public.{" "}
        <a href={REPO_URL} className="font-medium underline underline-offset-2">
          Vezi codul pe GitHub
        </a>
      </p>
    </main>
  );
}
