"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { SectionBand } from "@/components/shell/section-band";
import { difficultyOptions } from "../difficulty";
import { reviewCriteria, summarizeProgress } from "../student-progress";
import { useDailyWorkRetention } from "./daily-scratchpad-provider";
import { useStudentProgress } from "./use-student-progress";

const percentage = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" });
// Painéis por grupo de informação; no celular ocupam a largura toda.
const panel = "-mx-5 border-y bg-panel px-5 py-5 sm:mx-0 sm:rounded-lg sm:border sm:px-8 sm:py-6";
const metricLabel = "text-sm font-semibold text-muted-foreground";
const bar = "h-1 w-full appearance-none overflow-hidden bg-border [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-primary";
const durationPlaceholder = <><span aria-hidden="true">—</span><span className="sr-only">Sem medições</span></>;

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
      <h2 id={id} className="mb-2 font-display text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function StatRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5 text-sm">
      <dt className="wrap-anywhere">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function RateDetails({ correct, total, compact }: { correct: number; total: number; compact?: boolean }) {
  return (
    <>
      {compact ? (
        <>
          <span className="sr-only">{correct} de {total}</span>
          <span aria-hidden="true" className="whitespace-nowrap">{correct}/{total}</span>
        </>
      ) : <span className="whitespace-nowrap">{correct} de {total}</span>}
      {" "}<span className="whitespace-nowrap text-xs font-normal text-muted-foreground">· {percentage.format(correct / total)}</span>
    </>
  );
}

export function StudentStatistics({ date }: { date: string }) {
  useDailyWorkRetention(date);
  const { answers, ready, writeFailed, account } = useStudentProgress();
  const summary = summarizeProgress(answers.values(), date, account.profile ? "account" : "local");
  const { accuracy, correct, total, time } = summary;
  const imports = [...answers.values()].filter(({ origin }) => origin === "imported").length;
  const metrics = [
    { label: "Sequência atual", value: summary.streak.current, unit: summary.streak.current === 1 ? "dia" : "dias" },
    { label: "Recorde", value: summary.streak.best, unit: summary.streak.best === 1 ? "dia" : "dias" },
    { label: "Desafios concluídos", value: summary.completed },
    { label: "Desafios perfeitos", value: summary.perfectChallenges },
  ];
  const review = summary.bySubject.filter((subject) => subject.review);
  const hasReviewSample = summary.bySubject.some(({ total }) => total >= reviewCriteria.minimumAnswers);
  const recorded = time.total.count;
  const scrollableHistory = summary.byDate.length > 8;

  return (
    <div data-study-page="" className="tabular-nums [--band-max:72rem]">
      <SectionBand title="Estatísticas">
        <time dateTime={date}>{dateFormat.format(new Date(date))}</time>
      </SectionBand>
      <div className="mx-auto mt-6 max-w-[72rem] sm:mt-8">
      {account.profile && account.status !== "synced" && <p className="mb-3 text-sm text-muted-foreground" role="status">
        {account.status === "pending" ? "Sincronizando respostas…" : "Sincronização indisponível. O histórico pode estar incompleto."}
      </p>}
      {imports > 0 && <p className="mb-3 text-sm text-muted-foreground">
        {imports === 1 ? "1 resposta importada" : imports + " respostas importadas"} do navegador. Os indicadores da conta usam correções sincronizadas pelo servidor.
      </p>}
      {writeFailed && <p className="mb-3 text-sm">Algumas respostas só estão disponíveis nesta aba.</p>}

      {!ready ? <p role="status" className="text-sm text-muted-foreground">Carregando estatísticas…</p> : (
        <>
          <div className={panel}>
          <section aria-labelledby="accuracy-stats" className="border-b pb-6 sm:pb-7">
            <div className="min-w-0">
              <h2 id="accuracy-stats" className={metricLabel}>Precisão geral</h2>
              <p className="mt-2 font-display text-[4rem] leading-none font-bold sm:text-[5.5rem]">
                {accuracy === null ? <><span aria-hidden="true" className="text-border">—</span><span className="sr-only">Sem respostas</span></> : (
                  <>{percentage.format(accuracy).slice(0, -1)}<span className="text-[0.64em]">%</span></>
                )}
              </p>
              <p className="mt-3 text-sm text-muted-foreground sm:text-base">
                {correct} {correct === 1 ? "acerto" : "acertos"} em {total} {total === 1 ? "questão" : "questões"}
              </p>
            </div>
          </section>

          <dl className="grid grid-cols-2 pt-2 sm:grid-cols-4 sm:pt-5">
            {metrics.map(({ label, value, unit }) => (
              <div key={label}
                className="relative min-w-0 py-3 even:ps-4 nth-[n+3]:border-t sm:ps-4 sm:pe-3 sm:py-0 sm:nth-[n+3]:border-t-0 sm:not-first:before:absolute sm:not-first:before:inset-y-2.5 sm:not-first:before:start-0 sm:not-first:before:border-s sm:not-first:before:border-border">
                <dt className="text-xs leading-snug text-muted-foreground sm:text-sm">{label}</dt>
                <dd className="mt-1.5 font-display text-[1.75rem] leading-none font-bold wrap-anywhere">
                  {value}{unit && <> <span className="ms-1 font-sans text-sm font-medium text-muted-foreground">{unit}</span></>}
                </dd>
              </div>
            ))}
          </dl>
          </div>

          {total === 0 ? (
            <section aria-labelledby="empty-stats-title" className={panel + " mt-4 sm:mt-5"}>
              <h2 id="empty-stats-title" className="font-display text-xl font-bold">
                {account.profile ? "Nenhuma correção sincronizada ainda" : "Nenhuma resposta ainda"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Responda ao desafio para acompanhar seu desempenho.</p>
              <Link href="/" prefetch={false}
                className="mt-4 inline-flex min-h-12 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover motion-safe:transition-colors">
                Ver desafio diário
              </Link>
            </section>
          ) : (
            <>
              <div className={panel + " mt-4 grid gap-y-5 sm:mt-5 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)] lg:gap-x-11"}>
                <div className="min-w-0">
                  <StatsSection id="difficulty-stats" title="Desempenho por dificuldade">
                    <ul className="space-y-2.5 pt-2" role="list">
                      {difficultyOptions.map(({ value, label }) => {
                        const { total, correct } = summary.byDifficulty[value];
                        return (
                          <li key={value} className="grid grid-cols-[minmax(0,1fr)_7ch] items-start gap-x-4 text-sm">
                            <p className="font-medium">
                              {label}
                              {total > 0 && <span className="ms-2 text-xs font-normal text-muted-foreground">{correct} de {total}</span>}
                            </p>
                            <p className="row-span-2 justify-self-end text-right font-semibold whitespace-nowrap">
                              {total ? percentage.format(correct / total) : <span className="text-xs font-normal text-muted-foreground">Sem respostas</span>}
                            </p>
                            {total > 0 && (
                              <progress aria-hidden="true" max={total} value={correct}
                                className={"col-start-1 mt-1.5 " + bar} />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </StatsSection>

                  <div className="mt-6 border-t pt-4">
                    <StatsSection id="subject-stats" title="Assuntos praticados">
                      {summary.bySubject.length ? (
                        <dl className="divide-y divide-border/75">
                          {summary.bySubject.map(({ key, label, correct, total }) => (
                            <StatRow key={key} label={label}><RateDetails correct={correct} total={total} compact /></StatRow>
                          ))}
                        </dl>
                      ) : <p className="text-sm text-muted-foreground">Nenhuma resposta com assunto registrado.</p>}
                      {summary.withoutSubject > 0 && <p className="mt-2 text-sm text-muted-foreground">
                        Respostas sem assunto registrado: {summary.withoutSubject}.
                      </p>}
                    </StatsSection>
                  </div>
                </div>

                <div className="min-w-0 border-t pt-5 lg:border-s lg:border-t-0 lg:ps-11 lg:pt-0">
                  <section aria-labelledby="time-stats">
                    <h2 id="time-stats" className={metricLabel}>Tempo médio de resolução</h2>
                    <p className="mt-1.5 font-display text-3xl leading-none font-bold wrap-anywhere sm:text-4xl">
                      {recorded ? <span>{formatDuration(time.total.totalMs / recorded)}</span> : durationPlaceholder}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {recorded === 1 ? "1 questão cronometrada" : recorded + " questões cronometradas"}
                    </p>
                    <dl aria-label="Tempo médio por dificuldade e total registrado" className="mt-3 divide-y divide-border/75 border-t [&>div]:py-1">
                      {difficultyOptions.map(({ value, label }) => {
                        const { count, totalMs } = time.byDifficulty[value];
                        return (
                          <StatRow key={value} label={label}>{count ? formatDuration(totalMs / count) : durationPlaceholder}</StatRow>
                        );
                      })}
                      <StatRow label="Total">{recorded ? formatDuration(time.total.totalMs) : durationPlaceholder}</StatRow>
                    </dl>
                    {!recorded && <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                      <p>Nenhuma questão corrigida com tempo registrado.</p>
                      <p>Inicie o cronômetro antes de confirmar a resposta.</p>
                    </div>}
                  </section>

                  <div className="mt-3.5 border-t pt-3.5">
                    <StatsSection id="review-stats" title="Assuntos para revisar">
                      {review.length ? (
                        <dl className="divide-y divide-border/75">
                          {review.map(({ key, label, correct, total }) => (
                            <StatRow key={key} label={label}><RateDetails correct={correct} total={total} compact /></StatRow>
                          ))}
                        </dl>
                      ) : <p className="text-sm text-muted-foreground">
                        {hasReviewSample ? "Nenhum assunto atende ao critério de revisão." : "Ainda não há respostas suficientes por assunto."}
                      </p>}
                      <p className="mt-1 text-sm text-muted-foreground">
                        Pelo menos {reviewCriteria.minimumAnswers} respostas e menos de {reviewCriteria.accuracyPercent}% de acertos.
                      </p>
                    </StatsSection>
                  </div>
                </div>
              </div>

            </>
          )}

          {summary.byDate.length > 0 && (
              <div className={panel + " mt-4 sm:mt-5"}>
                <StatsSection id="participation-history" title="Histórico">
                  {scrollableHistory && <p id="history-scroll-hint" className="mb-2 text-sm text-muted-foreground">
                    Role a tabela para consultar dias anteriores.
                  </p>}
                  <div className={"overflow-auto border-y border-border" + (scrollableHistory ? " max-h-[26rem]" : "")}
                    tabIndex={scrollableHistory ? 0 : undefined}
                    role={scrollableHistory ? "region" : undefined}
                    aria-label={scrollableHistory ? "Tabela de atividade com rolagem" : undefined}
                    aria-describedby={scrollableHistory ? "history-scroll-hint" : undefined}>
                    <table aria-labelledby="participation-history" className="w-full text-left text-sm">
                      <thead className="sticky top-0 bg-panel text-sm text-muted-foreground">
                        <tr>
                          <th scope="col" className="w-[44%] px-2.5 py-2 font-medium sm:w-1/2 sm:px-6">Data</th>
                          <th scope="col" className="px-1.5 py-2 font-medium sm:px-3">Resultado</th>
                          <th scope="col" className="px-2.5 py-2 text-right font-medium sm:px-6">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/75 border-t">
                        {summary.byDate.map(({ date: day, correct, total, completed, imported }) => (
                          <tr key={day}>
                            <th scope="row" className="px-2.5 py-2.5 font-normal sm:px-6"><time dateTime={day}>{dateFormat.format(new Date(day))}</time></th>
                            <td className="px-1.5 py-2.5 sm:px-3">
                              {total > 0 && <div className="font-semibold"><RateDetails correct={correct} total={total} /></div>}
                              {imported && <span className="text-xs text-muted-foreground">
                                {imported} {imported === 1 ? "importada" : "importadas"}
                              </span>}
                            </td>
                            <td className={"px-2.5 py-2.5 text-right font-medium sm:px-6 " + (completed ? "text-success" : "text-muted-foreground")}>
                              {completed ? "Concluído" : total ? "Parcial" : "Importado"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </StatsSection>
              </div>
          )}
        </>
      )}
      <p className="mt-6 text-xs leading-5 text-muted-foreground">
        {account.profile ? "Progresso vinculado à sua conta." : "Progresso armazenado neste navegador."}
      </p>
      </div>
    </div>
  );
}
