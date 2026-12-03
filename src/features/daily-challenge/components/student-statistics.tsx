"use client";

import type { ReactNode } from "react";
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
    <section className="mt-9" aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function StatRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-sm">
      <dt>{label}</dt>
      <dd className="text-muted-foreground tabular-nums">{children}</dd>
    </div>
  );
}

export function StudentStatistics({ date }: { date: string }) {
  useDailyWorkRetention(date);
  const { answers, ready, writeFailed, account } = useStudentProgress();
  const summary = summarizeProgress(answers.values(), date);
  const imports = [...answers.values()].filter(({ origin }) => origin === "imported").length;
  const metrics = [
    ["Desafios concluídos", summary.completed],
    ["Desafios com três acertos", summary.perfectChallenges],
    ["Questões respondidas", summary.total],
    ["Acertos", summary.correct],
    ["Taxa de acertos", summary.accuracy === null ? "Sem respostas" : percentage.format(summary.accuracy)],
    ["Sequência atual (dias)", summary.streak.current],
    ["Maior sequência (dias)", summary.streak.best],
  ] as const;
  const review = summary.bySubject.filter((subject) => subject.review);
  const recorded = summary.time.total.count;

  return (
    <>
      <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">Estatísticas</h1>
      <p className="mt-2 leading-7 text-muted-foreground">{account.profile
        ? "Seu progresso na conta." : "Seu progresso neste navegador."}</p>
      {account.profile && account.status !== "synced" && <p className="mt-2 text-sm text-muted-foreground" role="status">
        {account.status === "pending" ? "Sincronizando respostas…" : "Sincronização indisponível. O histórico pode estar incompleto."}
      </p>}
      {imports > 0 && <p className="mt-2 text-sm text-muted-foreground">
        {imports === 1 ? "1 resposta importada" : imports + " respostas importadas"} do navegador com resultado informado no histórico local.
      </p>}
      {writeFailed && <p className="mt-2 text-sm">Algumas respostas só estão disponíveis nesta aba.</p>}
      {!ready ? <p role="status" className="mt-6 text-sm">Carregando estatísticas…</p> : summary.total === 0 ? (
        <div className="mt-6 text-sm">
          <p className="text-muted-foreground">Seu histórico começa com a primeira resposta corrigida.</p>
          <Link href="/" prefetch={false} className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            Ver desafio diário
          </Link>
        </div>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-5 border-y border-border py-5 lg:grid-cols-4">
            {metrics.map(([label, value]) => (
              <div key={label} className="row-span-2 grid grid-rows-subgrid gap-y-1">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <StatsSection id="difficulty-stats" title="Por dificuldade">
            <dl className="divide-y divide-border">
              {difficultyOptions.map(({ value, label }) => {
                const { total, correct } = summary.byDifficulty[value];
                return (
                  <StatRow key={value} label={label}>{formatRate(correct, total)}</StatRow>
                );
              })}
            </dl>
          </StatsSection>
          <StatsSection id="subject-stats" title="Por assunto">
            {summary.bySubject.length ? (
              <dl className="divide-y divide-border">
                {summary.bySubject.map(({ key, label, correct, total }) => (
                  <StatRow key={key} label={label}>{formatRate(correct, total)}</StatRow>
                ))}
              </dl>
            ) : <p className="text-sm text-muted-foreground">Nenhuma resposta com assunto registrado.</p>}
            {summary.withoutSubject > 0 && <p className="mt-2 text-sm text-muted-foreground">
              Respostas sem assunto registrado: {summary.withoutSubject}.
            </p>}
          </StatsSection>
          <StatsSection id="review-stats" title="Assuntos para revisar">
            <p className="text-sm text-muted-foreground">
              A sugestão usa os assuntos com pelo menos {reviewCriteria.minimumAnswers} respostas e menos de {reviewCriteria.accuracyPercent}% de acertos.
            </p>
            {review.length ? (
              <dl className="mt-2 divide-y divide-border">
                {review.map(({ key, label, correct, total }) => (
                  <StatRow key={key} label={label}>{formatRate(correct, total)}</StatRow>
                ))}
              </dl>
            ) : <p className="mt-2 text-sm text-muted-foreground">Nenhum assunto atende ao critério por enquanto.</p>}
          </StatsSection>
          <StatsSection id="participation-history" title="Evolução e histórico">
              <table className="w-full table-fixed text-left text-sm tabular-nums">
                <thead className="border-b border-border">
                  <tr>
                    <th scope="col" className="w-[34%] pb-2 font-medium">Data</th>
                    <th scope="col" className="w-[37%] px-2 pb-2 font-medium">Acertos</th>
                    <th scope="col" className="pb-2 font-medium">Desafio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {summary.byDate.map(({ date: day, correct, total, completed }) => (
                    <tr key={day}>
                      <th scope="row" className="py-2 font-normal"><time dateTime={day}>{dateFormat.format(new Date(day))}</time></th>
                      <td className="px-2 py-2">{formatRate(correct, total)}</td>
                      <td className="py-2 text-muted-foreground">{completed ? "Concluído" : "Parcial"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </StatsSection>
          <StatsSection id="time-stats" title="Tempo de resolução">
            {recorded ? (
              <>
                <dl className="divide-y divide-border">
                  <StatRow label="Total registrado">{formatDuration(summary.time.total.totalMs)}</StatRow>
                  <StatRow label="Média geral">{formatDuration(summary.time.total.totalMs / recorded)} · {measurementCount(recorded)}</StatRow>
                </dl>
                <h3 className="mt-5 text-sm font-semibold">Média por dificuldade</h3>
                <dl className="mt-1 divide-y divide-border">
                  {difficultyOptions.map(({ value, label }) => {
                    const { count, totalMs } = summary.time.byDifficulty[value];
                    return <StatRow key={value} label={label}>{count
                      ? `${formatDuration(totalMs / count)} · ${measurementCount(count)}` : "Sem medições"}</StatRow>;
                  })}
                </dl>
              </>
            ) : <p className="text-sm text-muted-foreground">Nenhuma questão corrigida com tempo registrado.</p>}
          </StatsSection>
        </>
      )}
    </>
  );
}

function measurementCount(count: number) {
  return count === 1 ? "1 medição" : `${count} medições`;
}

