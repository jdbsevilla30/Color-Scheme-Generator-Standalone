import React from "react"
import "./design-system.css"

export function Card({ className = "", ...props }) {
  return <article className={`ds-card ${className}`.trim()} {...props} />
}

/** @param {React.ComponentPropsWithoutRef<"button"> & { variant?: string }} props */
export function Button({ variant = "primary", type = "button", className = "", ...props }) {
  return <button type={type} className={`ds-button ${className}`.trim()} data-variant={variant} {...props} />
}

export function TextField({ label, id = undefined, ...props }) {
  const generatedId = React.useId()
  return (
    <label className="ds-field" htmlFor={id ?? generatedId}>
      {label}
      <input id={id ?? generatedId} {...props} />
    </label>
  )
}

export function Notice({ tone = "info", className = "", ...props }) {
  return <div className={`ds-notice ${className}`.trim()} data-tone={tone} {...props} />
}
