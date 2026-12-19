"use client";

import { Check } from "lucide-react";
import { NO_OPINION_HINT, otherKey, type Answers, type Question, type SurveyCtx } from "@/lib/survey/schema";

/** 질문 하나를 그리는 입력 컴포넌트 모음 (선택 버튼 / 5점 척도 / 복수 선택 / 짧은 주관식) */

interface Props {
  q: Question;
  ctx: SurveyCtx;
  answers: Answers;
  onChange: (id: string, value: string | string[]) => void;
  /** 필수 응답이 비어 있다고 알려 줄지 */
  showError: boolean;
}

const optionBase =
  "flex min-h-[54px] w-full items-center gap-3 rounded-[14px] border px-4 py-3 text-left text-[15px] leading-[22px] transition active:scale-[0.99]";
const optionOff = "border-[#d9d9d9] bg-white text-[#1f1f1f]";
const optionOn = "border-[#131313] bg-[#131313] text-white";

function TextArea({
  value,
  onChange,
  max,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  placeholder?: string;
  label: string;
}) {
  return (
    <div>
      <textarea
        aria-label={label}
        value={value}
        maxLength={max}
        rows={3}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full resize-none rounded-[14px] border border-[#d9d9d9] bg-white px-4 py-3 text-base leading-6 outline-none placeholder:text-mono-muted focus:border-[#131313]"
      />
      <p className="mt-1 text-right text-xs text-[#a1a1aa]">
        {value.length}/{max}
      </p>
    </div>
  );
}

export function QuestionField({ q, ctx, answers, onChange, showError }: Props) {
  const required = q.required(ctx);
  const value = answers[q.id];
  const options = q.options ?? [];
  const max = q.maxLength ?? 500;
  const empty =
    q.kind === "text"
      ? !(typeof value === "string" && value.trim())
      : q.kind === "multi"
        ? !(Array.isArray(value) && value.length > 0)
        : !(typeof value === "string" && value);

  let body: React.ReactNode = null;

  if (q.kind === "single") {
    body = (
      <div role="radiogroup" aria-label={q.title(ctx)} className="flex flex-col gap-2">
        {options.map((o) => {
          const on = value === o.code;
          return (
            <button
              key={o.code}
              type="button"
              role="radio"
              aria-checked={on}
              className={`${optionBase} ${on ? optionOn : optionOff}`}
              onClick={() => onChange(q.id, o.code)}
            >
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                  on ? "border-white bg-white text-[#131313]" : "border-[#bdbdbd]"
                }`}
              >
                {on && <Check size={13} strokeWidth={3} aria-hidden />}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (q.kind === "scale") {
    const selected = options.find((o) => o.code === value);
    body = (
      <div>
        <div role="radiogroup" aria-label={q.title(ctx)} className="grid grid-cols-5 gap-2">
          {options.map((o) => {
            const on = value === o.code;
            return (
              <button
                key={o.code}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${o.score}점 ${o.label}`}
                className={`flex h-14 items-center justify-center rounded-[14px] border text-lg font-semibold transition active:scale-95 ${
                  on ? optionOn : optionOff
                }`}
                onClick={() => onChange(q.id, o.code)}
              >
                {o.score}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between gap-4 text-xs leading-4 text-[#8a8a8a]">
          <span className="max-w-[45%]">{options[0]?.label}</span>
          <span className="max-w-[45%] text-right">{options[options.length - 1]?.label}</span>
        </div>
        <p className="mt-3 min-h-[22px] text-center text-[15px] leading-[22px] text-[#131313]">
          {selected ? `${selected.score}점 · ${selected.label}` : ""}
        </p>
      </div>
    );
  }

  if (q.kind === "multi") {
    const picked = Array.isArray(value) ? value : [];
    const toggle = (code: string) => {
      let next: string[];
      if (picked.includes(code)) next = picked.filter((c) => c !== code);
      else if (code === q.exclusiveCode) next = [code]; // "불편한 점 없음"은 다른 선택과 함께 고를 수 없어요.
      else next = [...picked.filter((c) => c !== q.exclusiveCode), code];
      onChange(q.id, next);
    };
    const otherOn = q.otherCode ? picked.includes(q.otherCode) : false;
    body = (
      <div className="flex flex-col gap-2" role="group" aria-label={q.title(ctx)}>
        {options.map((o) => {
          const on = picked.includes(o.code);
          return (
            <div key={o.code} className="flex flex-col gap-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                className={`${optionBase} ${on ? optionOn : optionOff}`}
                onClick={() => toggle(o.code)}
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-[6px] border ${
                    on ? "border-white bg-white text-[#131313]" : "border-[#bdbdbd]"
                  }`}
                >
                  {on && <Check size={13} strokeWidth={3} aria-hidden />}
                </span>
                {o.label}
              </button>
              {o.code === q.otherCode && otherOn && (
                <TextArea
                  label="기타 내용"
                  value={typeof answers[otherKey(q.id)] === "string" ? (answers[otherKey(q.id)] as string) : ""}
                  onChange={(v) => onChange(otherKey(q.id), v)}
                  max={300}
                  placeholder="직접 입력해 주세요"
                />
              )}
            </div>
          );
        })}
        {q.followUp && (
          <div className="mt-3">
            <p className="mb-2 text-sm leading-5 text-[#6e6e6e]">{q.followUp.hint}</p>
            <p className="-mt-1 mb-2 text-sm leading-5 text-[#6e6e6e]">{NO_OPINION_HINT}</p>
            <TextArea
              label="중간에 멈추게 된 상황"
              value={typeof answers[q.followUp.id] === "string" ? (answers[q.followUp.id] as string) : ""}
              onChange={(v) => onChange(q.followUp!.id, v)}
              max={q.maxLength ?? 500}
            />
          </div>
        )}
      </div>
    );
  }

  if (q.kind === "text") {
    body = (
      <TextArea
        label={q.title(ctx)}
        value={typeof value === "string" ? value : ""}
        onChange={(v) => onChange(q.id, v)}
        max={max}
        placeholder={q.placeholder}
      />
    );
  }

  const otherMissing =
    q.otherCode &&
    Array.isArray(value) &&
    value.includes(q.otherCode) &&
    !(typeof answers[otherKey(q.id)] === "string" && (answers[otherKey(q.id)] as string).trim());
  const followMissing =
    q.followUp &&
    required &&
    !(typeof answers[q.followUp.id] === "string" && (answers[q.followUp.id] as string).trim());
  const error = showError && ((required && empty) || otherMissing || followMissing);

  return (
    <section className="flex flex-col gap-3" data-question={q.id}>
      <div>
        <h2 className="text-[19px] font-semibold leading-[28px] text-[#141414]">
          {q.title(ctx)}{" "}
          <span
            className={`ml-1 inline-block rounded-full px-2 py-0.5 align-middle text-[11px] font-normal ${
              required ? "bg-[#131313] text-white" : "bg-[#f0f0f0] text-[#6e6e6e]"
            }`}
          >
            {required ? "필수" : "선택"}
          </span>
        </h2>
        {q.hint && <p className="mt-1 text-sm leading-5 text-[#6e6e6e]">{q.hint}</p>}
        {q.kind === "text" && required && <p className="mt-1 text-sm leading-5 text-[#6e6e6e]">{NO_OPINION_HINT}</p>}
      </div>
      {body}
      {error && (
        <p role="alert" className="text-sm text-[#d92d20]">
          {otherMissing ? "기타 내용을 입력해 주세요." : !empty && followMissing ? "내용을 입력해 주세요. 없으면 '없어요'라고 적어 주세요." : "이 질문에 답해 주세요."}
        </p>
      )}
    </section>
  );
}
