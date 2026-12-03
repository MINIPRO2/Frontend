import React from "react";
import { Icon, IconName } from "./Icon";
import { Alert } from "./Alert";

export interface TextFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "id"> {
  id: string;
  label: string;
  labelAction?: React.ReactNode;
  icon?: IconName;
  trailingElement?: React.ReactNode;
  helpText?: string;
  error?: string;
  isInvalid?: boolean;
  statusMessage?: React.ReactNode;
  containerClassName?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}

export function TextField({
  id,
  label,
  labelAction,
  icon,
  trailingElement,
  helpText,
  error,
  isInvalid,
  statusMessage,
  containerClassName = "",
  inputRef,
  className = "",
  ...inputProps
}: TextFieldProps) {
  const invalid = Boolean(error || isInvalid);
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;

  const describedByIds: string[] = [];
  if (helpText) describedByIds.push(helpId);
  if (error) describedByIds.push(errorId);
  const ariaDescribedBy =
    describedByIds.length > 0 ? describedByIds.join(" ") : undefined;

  const paddingLeft = icon ? "pl-11" : "pl-3.5";
  const paddingRight = trailingElement ? "pr-12" : "pr-3.5";

  return (
    <div className={containerClassName}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={id} className="block text-sm font-bold text-slate-200">
          {label}
        </label>
        {labelAction}
      </div>

      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
            <Icon name={icon} size={18} />
          </span>
        )}
        <input
          ref={inputRef}
          id={id}
          aria-invalid={invalid}
          aria-describedby={ariaDescribedBy}
          className={`app-focus h-12 w-full rounded-xl border bg-white ${paddingLeft} ${paddingRight} text-[15px] text-slate-100 placeholder:text-slate-400 transition ${
            invalid
              ? "border-red-500 ring-1 ring-red-500/30"
              : "border-slate-600 hover:border-slate-500"
          } ${className}`}
          {...inputProps}
        />
        {trailingElement}
      </div>

      {helpText && (
        <p id={helpId} className="mt-1.5 text-xs leading-relaxed text-slate-400">
          {helpText}
        </p>
      )}

      {statusMessage}

      {error && (
        <Alert id={errorId} variant="error" compact className="mt-1.5">
          {error}
        </Alert>
      )}
    </div>
  );
}
