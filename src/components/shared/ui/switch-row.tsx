"use client";

import { useId } from "react";

/** Satu pilihan ya/tidak: nama dan penjelasannya di kiri, sakelar di kanan. Seluruh barisnya bisa diketuk. */
export function SwitchRow({ label, hint, checked, disabled, onChange }: {
  label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="switch-row">
      <span><span id={id}>{label}</span>{hint && <small id={`${id}-hint`}>{hint}</small>}</span>
      <input type="checkbox" role="switch" aria-labelledby={id} aria-describedby={hint ? `${id}-hint` : undefined} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

export const NON_ROUTINE_LABEL = "Tidak rutin";
export const NON_ROUTINE_HINT = "Tetap dihitung di saldo dan total, tetapi tidak dipakai untuk melihat pola.";
