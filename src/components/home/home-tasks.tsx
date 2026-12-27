"use client";

import { useState } from "react";
import { CaretRight, CheckCircle } from "@phosphor-icons/react";
import type { HomeTask } from "@/lib/domain/home-tasks";
import { PayBillButton, SettleReceivableButton } from "../pay-bill-button";
import { AppLink } from "../shared/layout/app-link";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_MD, ICON_SM } from "../shared/ui/icon-size";
import { Card, Chip } from "../shared/ui/ui";

/** Di ponsel paling banyak sebanyak ini sebelum "Lihat semua" (home.css). */
const PHONE_COUNT = 3;

function TaskAction({ action }: { action: HomeTask["action"] }) {
  if (action.type === "bill") return <PayBillButton {...action} />;
  if (action.type === "settle") return <SettleReceivableButton {...action} />;
  return <AppLink className="finance-secondary" href={action.href} aria-label={action.name}>{action.label}</AppLink>;
}

/** Satu baris per hal, satu tombol. Di ponsel seluruh baris adalah tombolnya. */
export function HomeTasks({ tasks }: { tasks: readonly HomeTask[] }) {
  const [all, setAll] = useState(false);
  const more = tasks.length > PHONE_COUNT && <button type="button" className="text-link phone-only" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Lihat lebih sedikit" : `Lihat semua (${tasks.length})`}</button>;
  return (
    <Card className="home-tasks" title="Perlu dikerjakan" action={more || undefined}>
      {!tasks.length ? <p className="home-tasks-empty"><CheckCircle size={ICON_MD} aria-hidden="true" />Tidak ada yang perlu dikerjakan</p> : (
        <ul data-all={all || undefined}>{tasks.map((task) => (
          <li key={task.id}>
            <div className="home-task-copy">
              <strong>{task.title}</strong>
              {task.due && <Chip tone={task.due.tone}>{task.due.text}</Chip>}
              <span>{task.detail}</span>
            </div>
            {task.amount && <FinancialAmount value={task.amount} />}
            <TaskAction action={task.action} />
            <CaretRight className="phone-only" size={ICON_SM} aria-hidden="true" />
          </li>
        ))}</ul>
      )}
    </Card>
  );
}
