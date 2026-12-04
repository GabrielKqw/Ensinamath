"use client";

import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { difficultyOptions } from "../difficulty";
import { reviewCriteria, summarizeProgress } from "../student-progress";
import { useDailyWorkRetention } from "./daily-scratchpad-provider";
import { useStudentProgress } from "./use-student-progress";

const percentage = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" });

function formatRate(correct: number, total: number) {
  return total ? `${correct} de ${total} · ${percentage.format(correct / total)}` : "Sem respostas";
}

function formatDuration(ms: number) {
  if (ms === 0) return "0 s";
  if (ms < 1000) return "Menos de 1 s";
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`, seconds % 60 && `${seconds % 60} s`]
    .filter(Boolean).join(" ");
}

function StatsSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function StatRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-sm">
      <dt>{label}</dt>
      <dd className="text-muted-foreground tabular-nums">{children}</dd>
    </div>
  );
}

function BarStatRow({ label, children, bar }: {
  label: string;
  children: ReactNode;
  bar?: { value: number; max: number };
}) {
  return (
    <div className={"relative grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 pt-3.5 text-sm " + (bar ? "pb-7" : "pb-3.5")}>
      <dt className="font-medium wrap-anywhere">{label}</dt>
      <dd className="text-right text-xs tabular-nums text-muted-foreground sm:text-sm">
        {children}
        {bar && (
          <progress aria-hidden="true" max={bar.max} value={bar.value}
            className="absolute inset-x-0 bottom-3 h-1.5 w-full appearance-none overflow-hidden rounded-full bg-border [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary" />
        )}
      </dd>
    </div>
  );
}

export function StudentStatistics({ date }: { date: string }) {
  useDailyWorkRetention(date);
  const { answers, ready, writeFailed, account } = useStudentProgress();
  const summary = summarizeProgress(answers.values(), date);
  const imports = [...answers.values()].filter(({ origin }) => origin === "imported").length;
  const metrics = [
    ["Questões respondidas", summary.total],
    ["Taxa de acertos", summary.accuracy === null ? "—" : percentage.format(summary.accuracy)],
    ["Sequência atual (dias)", summary.streak.current],
    ["Maior sequência (dias)", summary.streak.best],
  ] as const;
  const review = summary.bySubject.filter((subject) => subject.review);
  const recorded = summary.time.total.count;
  const averageByDifficulty = difficultyOptions.map(({ value, label }) => {
    const { count, totalMs } = summary.time.byDifficulty[value];
    return { value, label, averageMs: count ? totalMs / count : null };
  });
  const longestAverage = Math.max(1, ...averageByDifficulty.map(({ averageMs }) => averageMs ?? 0));
  const scrollableHistory = summary.byDate.length > 8;

  return (
    <div data-study-page="">
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.75rem]">Estatísticas</h1>
      <p className="mt-2.5 text-sm leading-6 text-muted-foreground">{account.profile
        ? "Seu progresso na conta." : "Seu progresso neste navegador."}</p>
      {account.profile && account.status !== "synced" && <p className="mt-2 text-sm text-muted-foreground" role="status">
        {account.status === "pending" ? "Sincronizando respostas…" : "Sincronização indisponível. O histórico pode estar incompleto."}
      </p>}
      {imports > 0 && <p className="mt-2 text-sm text-muted-foreground">
        {imports === 1 ? "1 resposta importada" : imports + " respostas importadas"} do navegador com resultado informado no histórico local.
      </p>}
      {writeFailed && <p className="mt-2 text-sm">Algumas respostas só estão disponíveis nesta aba.</p>}
      {!ready ? <p role="status" className="mt-6 text-sm text-muted-foreground">Carregando estatísticas…</p> : (
        <dl className="mt-6 grid grid-cols-2 border-y sm:mt-8 sm:grid-cols-4">
          {metrics.map(([label, value]) => (
            <div key={label}
              className="flex min-w-0 flex-col items-start gap-2 pe-3 py-4 even:border-s even:ps-3 nth-[n+3]:border-t sm:border-s sm:px-5 sm:py-5 sm:even:ps-5 sm:first:border-s-0 sm:first:ps-0 sm:nth-[n+3]:border-t-0">
              <dt className="text-xs leading-snug text-muted-foreground sm:text-sm">{label}</dt>
              <dd aria-label={value === "—" ? "Sem respostas" : undefined}
                className="mt-auto text-2xl leading-none font-semibold tracking-tight tabular-nums sm:text-4xl">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!ready ? null : summary.total === 0 ? (
        <section aria-labelledby="empty-stats-title" className="mt-6 rounded-md border bg-surface px-5 py-6 sm:mt-8 sm:px-6">
          <h2 id="empty-stats-title" className="text-xl font-semibold tracking-tight">Nenhuma resposta ainda</h2>
          <p className="mt-2 max-w-prose text-sm leading-6 text-muted-foreground">Seu histórico começa com a primeira resposta corrigida.</p>
          <Link href="/" prefetch={false}
            className="mt-4 inline-flex min-h-11 items-center gap-3 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover motion-safe:transition-colors">
            Ver desafio diário <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <>
          <dl className="grid gap-x-4 gap-y-2 border-b py-4 sm:grid-cols-3 sm:[&>div]:justify-start sm:[&>div:not(:first-child)]:border-s sm:[&>div:not(:first-child)]:ps-4">
            <StatRow label="Acertos">{summary.correct}</StatRow>
            <StatRow label="Desafios concluídos">{summary.completed}</StatRow>
            <StatRow label="Desafios com três acertos">{summary.perfectChallenges}</StatRow>
          </dl>
          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12">
            <div className="min-w-0 space-y-8">
              <StatsSection id="difficulty-stats" title="Por dificuldade">
                <dl className="divide-y border-y">
                  {difficultyOptions.map(({ value, label }) => {
                    const { total, correct } = summary.byDifficulty[value];
                    return (
                      <BarStatRow key={value} label={label} bar={total ? { value: correct, max: total } : undefined}>
                        {formatRate(correct, total)}
                      </BarStatRow>
                    );
                  })}
                </dl>
              </StatsSection>
              <StatsSection id="subject-stats" title="Por assunto">
                {summary.bySubject.length ? (
                  <dl className="divide-y border-y">
                    {summary.bySubject.map(({ key, label, correct, total }) => (
                      <BarStatRow key={key} label={label} bar={{ value: correct, max: total }}>
                        {formatRate(correct, total)}
                      </BarStatRow>
                    ))}
                  </dl>
                ) : <p className="text-sm text-muted-foreground">Nenhuma resposta com assunto registrado.</p>}
                {summary.withoutSubject > 0 && <p className="mt-2 text-sm text-muted-foreground">
                  Respostas sem assunto registrado: {summary.withoutSubject}.
                </p>}
              </StatsSection>
            </div>
            <div className="min-w-0 space-y-7 border-t pt-6 lg:border-t-0 lg:border-s lg:ps-6 lg:pt-0">
              <StatsSection id="review-stats" title="Assuntos para revisar">
                {review.length ? (
                  <dl className="divide-y rounded-md border bg-surface px-3">
                    {review.map(({ key, label, correct, total }) => (
                      <StatRow key={key} label={label}>{formatRate(correct, total)}</StatRow>
                    ))}
                  </dl>
                ) : <p className="text-sm leading-6 text-muted-foreground">Nenhum assunto atende ao critério por enquanto.</p>}
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  A sugestão usa os assuntos com pelo menos {reviewCriteria.minimumAnswers} respostas e menos de {reviewCriteria.accuracyPercent}% de acertos.
                </p>
              </StatsSection>
              <StatsSection id="time-stats" title="Tempo de resolução">
                {recorded ? (
                  <>
                    <dl className="divide-y divide-border">
                      <StatRow label="Média geral">{formatDuration(summary.time.total.totalMs / recorded)}</StatRow>
                      <StatRow label="Questões cronometradas">{recorded}</StatRow>
                      <StatRow label="Total registrado">{formatDuration(summary.time.total.totalMs)}</StatRow>
                    </dl>
                    <h3 className="mt-5 text-sm font-semibold">Média por dificuldade</h3>
                    <dl className="mt-1 divide-y border-y">
                      {averageByDifficulty.map(({ value, label, averageMs }) => (
                        <BarStatRow key={value} label={label}
                          bar={averageMs === null ? undefined : { value: averageMs, max: longestAverage }}>
                          {averageMs === null ? "Sem medições" : formatDuration(averageMs)}
                        </BarStatRow>
                      ))}
                    </dl>
                  </>
                ) : (
                  <div className="space-y-1 text-sm text-muted-foreground">
                    <p>Nenhuma questão corrigida com tempo registrado.</p>
                    <p>Inicie o cronômetro antes de confirmar a resposta.</p>
                  </div>
                )}
              </StatsSection>
            </div>
          </div>
          <div className="mt-9">
            <StatsSection id="participation-history" title="Evolução e histórico">
              {scrollableHistory && <p id="history-scroll-hint" className="mb-3 text-sm text-muted-foreground">
                Role a tabela para consultar dias anteriores.
              </p>}
              <div className={"overflow-auto rounded-md border" + (scrollableHistory ? " max-h-[28rem]" : "")}
                tabIndex={scrollableHistory ? 0 : undefined}
                role={scrollableHistory ? "region" : undefined}
                aria-label={scrollableHistory ? "Tabela de atividade com rolagem" : undefined}
                aria-describedby={scrollableHistory ? "history-scroll-hint" : undefined}>
                <table aria-labelledby="participation-history" className="w-full text-left text-sm tabular-nums">
                  <thead className="sticky top-0 bg-surface text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="border-b px-2.5 py-3 font-semibold sm:px-4">Data</th>
                      <th scope="col" className="border-b px-1.5 py-3 font-semibold sm:px-4">Acertos</th>
                      <th scope="col" className="border-b px-2.5 py-3 text-right font-semibold sm:px-4">Desafio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {summary.byDate.map(({ date: day, correct, total, completed }) => (
                      <tr key={day}>
                        <th scope="row" className="px-2.5 py-3 font-medium sm:px-4"><time dateTime={day}>{dateFormat.format(new Date(day))}</time></th>
                        <td className="px-1.5 py-3 sm:px-4">{formatRate(correct, total)}</td>
                        <td className={"px-2.5 py-3 text-right sm:px-4 " + (completed ? "text-success" : "text-muted-foreground")}>
                          {completed ? "Concluído" : "Parcial"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </StatsSection>
          </div>
        </>
      )}
    </div>
  );
}
